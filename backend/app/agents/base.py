import json
import os
import re
import threading
import time
from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Type, TypeVar

from dotenv import load_dotenv
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.models.admin_models import AgentConfig, AiUsageLedger, SystemSetting
from app.models.models import RecommendationLog

# Ensure backend/.env is loaded regardless of current working directory
_BACKEND_ENV = Path(__file__).resolve().parents[2] / ".env"
if _BACKEND_ENV.exists():
    load_dotenv(_BACKEND_ENV, override=False)
load_dotenv(override=False)

TModel = TypeVar("TModel", bound=BaseModel)


class LLMConfigurationError(RuntimeError):
    """Raised when no valid LLM API key or provider is configured for an agent."""


class AIQuotaExceededError(RuntimeError):
    """Raised when a student reaches their daily AI generation cap or an agent is paused."""


# Process-wide thread-safe round-robin cursor, DB key pool, and 429 cooldown tracker
_KEY_LOCK = threading.Lock()
_KEY_COOLDOWNS: Dict[str, float] = {}  # key_fingerprint -> unix timestamp until usable again
_DB_KEY_POOL: List[Tuple[str, str, str]] = []  # (provider, api_key, model_override)
_RR_COUNTER: int = 0

DEFAULT_DAILY_LIMITS: Dict[str, Tuple[str, int]] = {
    "doubt_solver_agent": ("daily_doubt_limit", 35),
    "learning_path_agent": ("daily_path_gen_limit", 6),
    "resource_curator_agent": ("daily_resource_swap_limit", 15),
    "dynamic_exam_agent": ("daily_exam_gen_limit", 8),
    "flashcard_agent": ("daily_flashcard_gen_limit", 12),
    "course_builder_agent": ("daily_course_build_limit", 5),
    "resume_agent": ("daily_resume_assist_limit", 15),
    "interview_coach_agent": ("daily_interview_limit", 12),
}


def _key_fp(api_key: str) -> str:
    return f"{api_key[:6]}...{api_key[-4:]}" if len(api_key) > 10 else "short_key"


def _is_rate_limit_error(exc: Exception) -> Tuple[bool, int]:
    msg = str(exc).lower()
    is_rl = any(tok in msg for tok in ("429", "rate limit", "rate_limit", "too many requests", "quota"))
    if not is_rl:
        return False, 0
    m = re.search(r"try again in\s+(\d+(?:\.\d+)?)\s*s", msg)
    secs = int(float(m.group(1))) + 2 if m else 60
    return True, max(15, min(secs, 300))


class BaseAgent(ABC):
    """Base interface for all NEXORA LLM-powered orchestration agents with key rotation, cooldowns & SQLite logging."""

    agent_type: str = "base_agent"
    model_tier: str = "heavy"  # "fast" | "heavy"

    def run(
        self,
        input_data: Dict[str, Any],
        db: Optional[Session] = None,
        student_id: Optional[int] = None,
        user_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Execute the agent, enforce Admin toggles/quotas when db is passed, and log telemetry."""
        if db is not None:
            self.enforce_agent_and_quota(db=db, user_id=user_id, agent_type=self.agent_type)

        self._last_llm_meta: Dict[str, Any] = {
            "provider": "cached",
            "model": "",
            "model_tier": self.model_tier,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
        }
        start = time.perf_counter()
        output_data = self._execute(input_data)
        latency_ms = max(1, int((time.perf_counter() - start) * 1000))

        if db is not None:
            self._log_run(db=db, student_id=student_id, input_data=input_data, output_data=output_data)
            self._record_usage(db=db, user_id=user_id, latency_ms=latency_ms, cache_hit=bool(output_data.get("cache_hit")))
        return output_data

    @classmethod
    def get_daily_limit(cls, db: Session, agent_type: str) -> Optional[int]:
        if agent_type not in DEFAULT_DAILY_LIMITS:
            return None
        setting_key, default_val = DEFAULT_DAILY_LIMITS[agent_type]
        row = db.query(SystemSetting).filter(SystemSetting.setting_key == setting_key).first()
        if row:
            try:
                return max(1, int(row.setting_value))
            except Exception:
                pass
        return default_val

    @classmethod
    def get_user_usage_today(cls, db: Session, user_id: int, agent_type: str) -> int:
        day_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        return (
            db.query(AiUsageLedger)
            .filter(
                AiUsageLedger.user_id == user_id,
                AiUsageLedger.agent_type == agent_type,
                AiUsageLedger.cache_hit.is_(False),
                AiUsageLedger.status == "success",
                AiUsageLedger.created_at >= day_start,
            )
            .count()
        )

    @classmethod
    def get_quota_summary(cls, db: Session, user_id: int) -> Dict[str, Any]:
        summary: Dict[str, Any] = {}
        for agent_name, (_sk, default_lim) in DEFAULT_DAILY_LIMITS.items():
            limit = cls.get_daily_limit(db, agent_name) or default_lim
            used = cls.get_user_usage_today(db, user_id, agent_name)
            summary[agent_name] = {"used": used, "limit": limit, "remaining": max(0, limit - used)}
        return summary

    @classmethod
    def enforce_agent_and_quota(
        cls,
        db: Session,
        user_id: Optional[int],
        agent_type: str,
    ) -> None:
        cfg = db.query(AgentConfig).filter(AgentConfig.agent_name == agent_type).first()
        if cfg and not cfg.is_enabled:
            raise AIQuotaExceededError(f"{cfg.display_name} is temporarily paused by the administrator.")
        if user_id is not None and agent_type in DEFAULT_DAILY_LIMITS:
            limit = cls.get_daily_limit(db, agent_type)
            if limit is not None:
                used = cls.get_user_usage_today(db, user_id, agent_type)
                if used >= limit:
                    raise AIQuotaExceededError(
                        f"Daily AI quota reached for {agent_type} ({used}/{limit}). "
                        "Saved flashcards, practice bank questions, and FAQ answers remain available."
                    )

    @classmethod
    def sync_db_keys(cls, db: Session) -> int:
        """Refresh the in-memory DB key pool from active ApiKeyConfig rows."""
        from app.models.admin_models import ApiKeyConfig

        rows = (
            db.query(ApiKeyConfig)
            .filter(ApiKeyConfig.is_active.is_(True))
            .order_by(ApiKeyConfig.id.asc())
            .all()
        )
        items = [
            ((r.provider or "groq").strip().lower(), (r.api_key or "").strip(), (r.model_override or "").strip())
            for r in rows
            if (r.api_key or "").strip()
        ]
        with _KEY_LOCK:
            _DB_KEY_POOL.clear()
            _DB_KEY_POOL.extend(items)
        return len(items)

    @classmethod
    def clear_key_cooldowns(cls) -> int:
        with _KEY_LOCK:
            cleared = len(_KEY_COOLDOWNS)
            _KEY_COOLDOWNS.clear()
        return cleared

    @classmethod
    def get_key_pool_status(cls) -> Dict[str, Any]:
        now = time.time()
        groq_keys = [k.strip() for k in (os.getenv("GROQ_API_KEYS") or "").split(",") if k.strip()]
        with _KEY_LOCK:
            db_keys = list(_DB_KEY_POOL)
            cooling = [fp for fp, until in _KEY_COOLDOWNS.items() if until > now]
        vision_cands = cls._get_vision_candidates("document_processing_agent")
        return {
            "groq_pool_size": len(groq_keys) + sum(1 for p, _, _ in db_keys if p == "groq"),
            "db_keys_active": len(db_keys),
            "cooling_keys_count": len(cooling),
            "cooling_fingerprints": cooling,
            "vision_providers_configured": len(vision_cands),
            "fast_model": os.getenv("GROQ_FAST_MODEL", "openai/gpt-oss-20b"),
            "heavy_model": os.getenv("GROQ_MODEL", "openai/gpt-oss-120b"),
        }

    def _record_usage(
        self,
        db: Session,
        user_id: Optional[int],
        latency_ms: int,
        cache_hit: bool = False,
        status: str = "success",
    ) -> None:
        meta = getattr(self, "_last_llm_meta", {}) or {}
        if not cache_hit and not meta.get("model"):
            return
        try:
            db.add(
                AiUsageLedger(
                    user_id=user_id,
                    agent_type=self.agent_type,
                    provider=str(meta.get("provider") or "cache"),
                    model=str(meta.get("model") or "db_cache"),
                    model_tier=str(meta.get("model_tier") or self.model_tier),
                    prompt_tokens=int(meta.get("prompt_tokens") or 0),
                    completion_tokens=int(meta.get("completion_tokens") or 0),
                    total_tokens=int(meta.get("total_tokens") or 0),
                    latency_ms=latency_ms,
                    cache_hit=cache_hit,
                    status=status,
                )
            )
            db.commit()
        except Exception:
            db.rollback()

    @abstractmethod
    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        """Run the LLM-powered agent logic."""
        raise NotImplementedError

    def _log_run(
        self,
        db: Session,
        student_id: Optional[int],
        input_data: Dict[str, Any],
        output_data: Dict[str, Any],
    ) -> None:
        """Persist every agent invocation in recommendation_logs."""
        try:
            log_entry = RecommendationLog(
                student_id=student_id,
                agent_type=self.agent_type,
                input_json=json.dumps(input_data, default=str)[:8000],
                output_json=json.dumps(output_data, default=str)[:8000],
            )
            db.add(log_entry)
            db.commit()
        except Exception:
            db.rollback()

    @classmethod
    def _get_candidate_credentials(cls, agent_type: str, model_tier: str = "heavy") -> List[Tuple[str, str, str, str]]:
        """Return ordered (provider, api_key, base_url, model) candidates with round-robin & cooldown skipping."""
        global _RR_COUNTER
        env_prefix = agent_type.upper()
        candidates: List[Tuple[str, str, str, str]] = []

        groq_base = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1")
        groq_model = (
            os.getenv("GROQ_FAST_MODEL", "openai/gpt-oss-20b")
            if model_tier == "fast"
            else os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
        )
        or_base = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
        or_model = os.getenv("OPENROUTER_MODEL", "openai/gpt-4o-mini")

        primary_provider = (os.getenv(f"{env_prefix}_PROVIDER") or "").strip().lower()
        primary_key = (os.getenv(f"{env_prefix}_API_KEY") or "").strip()

        if primary_key:
            if primary_provider == "openrouter" or primary_key.startswith("sk-or-"):
                candidates.append(("openrouter", primary_key, or_base, or_model))
            else:
                candidates.append(("groq", primary_key, groq_base, groq_model))

        # Add pool keys rotated via round-robin so load spreads across all keys
        pool_keys = [k.strip() for k in (os.getenv("GROQ_API_KEYS") or "").split(",") if k.strip()]
        if pool_keys:
            with _KEY_LOCK:
                offset = _RR_COUNTER % len(pool_keys)
                _RR_COUNTER += 1
            rotated = pool_keys[offset:] + pool_keys[:offset]
            for k in rotated:
                if all(k != c[1] for c in candidates):
                    candidates.append(("groq", k, groq_base, groq_model))

        or_pool_key = (os.getenv("OPENROUTER_API_KEY") or "").strip()
        if or_pool_key and all(or_pool_key != c[1] for c in candidates):
            candidates.append(("openrouter", or_pool_key, or_base, or_model))

        for env_name, env_val in os.environ.items():
            if env_name.endswith("_API_KEY") and (env_val or "").strip().startswith("sk-or-"):
                k = env_val.strip()
                if all(k != c[1] for c in candidates):
                    candidates.append(("openrouter", k, or_base, or_model))

        openai_key = (os.getenv("OPENAI_API_KEY") or "").strip()
        if openai_key and all(openai_key != c[1] for c in candidates):
            candidates.append(("openai", openai_key, "https://api.openai.com/v1", os.getenv("LLM_MODEL", "gpt-4o-mini")))

        # Include Admin-managed active keys from DB pool
        with _KEY_LOCK:
            db_pool = list(_DB_KEY_POOL)
        for prov, db_key, model_ovr in db_pool:
            if any(db_key == c[1] for c in candidates):
                continue
            if prov == "openrouter":
                candidates.append(("openrouter", db_key, or_base, model_ovr or or_model))
            elif prov == "openai":
                candidates.append(("openai", db_key, "https://api.openai.com/v1", model_ovr or os.getenv("LLM_MODEL", "gpt-4o-mini")))
            else:
                candidates.append(("groq", db_key, groq_base, model_ovr or groq_model))

        # Move keys currently in 429 cooldown to the very end (kept only as last-ditch fallback)
        now = time.time()
        with _KEY_LOCK:
            healthy = [c for c in candidates if _KEY_COOLDOWNS.get(_key_fp(c[1]), 0.0) <= now]
            cooling = [c for c in candidates if _KEY_COOLDOWNS.get(_key_fp(c[1]), 0.0) > now]
        return healthy + cooling

    @classmethod
    def _get_vision_candidates(cls, agent_type: str) -> List[Tuple[str, str, str, str]]:
        """Return ordered multimodal vision-capable (provider, api_key, base_url, model) candidates."""
        or_base = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
        or_vision_models = [
            os.getenv("OPENROUTER_VISION_MODEL", "").strip() or os.getenv("OPENROUTER_MODEL", "openai/gpt-4o-mini"),
            "google/gemini-2.0-flash-001",
        ]
        # Collect unique OpenRouter / OpenAI keys
        or_keys: List[str] = []
        for candidate_name in (
            f"{agent_type.upper()}_API_KEY",
            "OPENROUTER_API_KEY",
            "DYNAMIC_EXAM_AGENT_API_KEY",
        ):
            val = (os.getenv(candidate_name) or "").strip()
            if val.startswith("sk-or-") and val not in or_keys:
                or_keys.append(val)
        for env_name, env_val in os.environ.items():
            if env_name.endswith("_API_KEY") and (env_val or "").strip().startswith("sk-or-"):
                k = env_val.strip()
                if k not in or_keys:
                    or_keys.append(k)

        candidates: List[Tuple[str, str, str, str]] = []
        for k in or_keys:
            for model_name in or_vision_models:
                if model_name and ("openrouter", k, or_base, model_name) not in candidates:
                    candidates.append(("openrouter", k, or_base, model_name))

        openai_key = (os.getenv("OPENAI_API_KEY") or "").strip()
        if openai_key:
            candidates.append(("openai", openai_key, "https://api.openai.com/v1", os.getenv("OPENAI_VISION_MODEL", "gpt-4o-mini")))

        return candidates

    @classmethod
    def has_llm_key(cls, agent_type: str = "base_agent") -> bool:
        """Check whether at least one LLM API key is configured."""
        return len(cls._get_candidate_credentials(agent_type)) > 0

    @staticmethod
    def _extract_json_text(raw: str) -> str:
        """Extract JSON object/array from raw LLM text (handles markdown code fences)."""
        text = raw.strip()
        fenced = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
        if fenced:
            return fenced.group(1).strip()
        first_brace = text.find("{")
        last_brace = text.rfind("}")
        if first_brace != -1 and last_brace != -1 and last_brace > first_brace:
            return text[first_brace : last_brace + 1]
        return text

    def invoke_structured_llm(
        self,
        system_prompt: str,
        user_prompt: str,
        schema: Type[TModel],
        temperature: float = 0.2,
        max_tokens: int = 3000,
        model_tier: Optional[str] = None,
    ) -> TModel:
        """Invoke the configured LLM for this agent with cooldown handling and validate JSON against schema."""
        from langchain_core.messages import HumanMessage, SystemMessage
        from langchain_openai import ChatOpenAI

        tier = model_tier or self.model_tier
        candidates = self._get_candidate_credentials(self.agent_type, model_tier=tier)
        if not candidates:
            raise LLMConfigurationError(
                f"No LLM API key configured for {self.agent_type}. "
                "Default deterministic mode is disabled; configure API keys in backend/.env."
            )

        schema_json = json.dumps(schema.model_json_schema(), indent=2)
        enforced_system = (
            f"{system_prompt}\n\n"
            "CRITICAL OUTPUT RULES:\n"
            "- Return ONLY valid JSON matching the exact schema below.\n"
            "- Do NOT include markdown commentary outside the JSON.\n"
            f"JSON Schema:\n{schema_json}"
        )

        last_error: Optional[Exception] = None
        for provider, api_key, base_url, model in candidates:
            try:
                llm = ChatOpenAI(
                    model=model,
                    api_key=api_key,
                    base_url=base_url,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout=45,
                )
                response = llm.invoke(
                    [
                        SystemMessage(content=enforced_system),
                        HumanMessage(content=user_prompt),
                    ]
                )
                raw_content = str(getattr(response, "content", "") or "")
                json_text = self._extract_json_text(raw_content)
                parsed = json.loads(json_text)
                validated = schema.model_validate(parsed)

                # Capture token usage for AiUsageLedger
                usage = (getattr(response, "response_metadata", {}) or {}).get("token_usage") or {}
                p_tok = int(usage.get("prompt_tokens") or (len(enforced_system) + len(user_prompt)) // 4)
                c_tok = int(usage.get("completion_tokens") or len(raw_content) // 4)
                self._last_llm_meta = {
                    "provider": provider,
                    "model": model,
                    "model_tier": tier,
                    "prompt_tokens": p_tok,
                    "completion_tokens": c_tok,
                    "total_tokens": int(usage.get("total_tokens") or (p_tok + c_tok)),
                }
                return validated
            except Exception as exc:
                is_rl, cooldown_secs = _is_rate_limit_error(exc)
                if is_rl:
                    with _KEY_LOCK:
                        _KEY_COOLDOWNS[_key_fp(api_key)] = time.time() + cooldown_secs
                last_error = exc
                continue

        raise RuntimeError(
            f"All configured LLM providers failed for {self.agent_type}: {last_error}"
        )

    def invoke_vision_text(
        self,
        image_data_urls: List[str],
        instruction: str,
        max_tokens: int = 3500,
    ) -> str:
        """Transcribe/interpret scanned documents, handwritten notes, or syllabus images via a Vision LLM."""
        if not image_data_urls:
            return ""
        from openai import OpenAI

        candidates = self._get_vision_candidates(self.agent_type)
        if not candidates:
            raise LLMConfigurationError(
                f"No vision-capable LLM key configured for {self.agent_type}. "
                "Configure an OpenRouter or OpenAI key in backend/.env for image/handwritten syllabus OCR."
            )

        content_blocks: List[Dict[str, Any]] = [{"type": "text", "text": instruction}]
        for url in image_data_urls:
            content_blocks.append({"type": "image_url", "image_url": {"url": url}})

        last_error: Optional[Exception] = None
        for _provider, api_key, base_url, model in candidates:
            try:
                client = OpenAI(api_key=api_key, base_url=base_url, timeout=60)
                resp = client.chat.completions.create(
                    model=model,
                    messages=[{"role": "user", "content": content_blocks}],
                    temperature=0.1,
                    max_tokens=max_tokens,
                )
                txt = (resp.choices[0].message.content or "").strip()
                if txt:
                    u = getattr(resp, "usage", None)
                    p_tok = int(getattr(u, "prompt_tokens", 0) or 600)
                    c_tok = int(getattr(u, "completion_tokens", 0) or len(txt) // 4)
                    self._last_llm_meta = {
                        "provider": _provider,
                        "model": model,
                        "model_tier": "vision",
                        "prompt_tokens": p_tok,
                        "completion_tokens": c_tok,
                        "total_tokens": int(getattr(u, "total_tokens", 0) or (p_tok + c_tok)),
                    }
                    return txt
            except Exception as exc:
                last_error = exc
                continue

        raise RuntimeError(f"Vision OCR failed across all configured providers for {self.agent_type}: {last_error}")
