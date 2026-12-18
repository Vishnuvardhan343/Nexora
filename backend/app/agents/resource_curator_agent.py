import json
from typing import Any, Dict, List
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


TRUSTED_HOSTS = {
    "pytorch.org",
    "huggingface.co",
    "fastapi.tiangolo.com",
    "react.dev",
    "www.postgresql.org",
    "docs.docker.com",
    "visualgo.net",
    "cheatsheetseries.owasp.org",
    "ocw.mit.edu",
    "www.3blue1brown.com",
    "www.kaggle.com",
    "www.freecodecamp.org",
    "developer.mozilla.org",
    "docs.python.org",
    "scikit-learn.org",
    "kubernetes.io",
    "nptel.ac.in",
    "www.youtube.com",
    "youtube.com",
    "github.com",
    "roadmap.sh",
}


def check_url_verified(url: str) -> bool:
    """Verify URL syntax and reachability cleanly with fast fallback for trusted hosts."""
    try:
        parsed = urlparse((url or "").strip())
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            return False
        host = parsed.netloc.lower()
        if any(host == th or host.endswith("." + th) for th in TRUSTED_HOSTS):
            return True
        with httpx.Client(timeout=3.0, follow_redirects=True) as client:
            resp = client.head(url)
            if resp.status_code < 400:
                return True
            resp_get = client.get(url)
            return resp_get.status_code < 400
    except Exception:
        return False


class SwappedResourceItem(BaseModel):
    title: str
    resource_type: str  # Video, Interactive Lab, Documentation, Practice Repo, Cheatsheet
    learning_style: str  # Visual, Hands-on, Reading, Problem-Solving
    url: str
    why_useful: str
    is_free: bool = True


class ResourceSwapOutput(BaseModel):
    alternatives: List[SwappedResourceItem] = Field(min_length=2, max_length=4)


class ResourceCuratorAgent(BaseAgent):
    """Curates and swaps learning resources tailored to student preferences and topic goals."""

    agent_type = "resource_curator_agent"
    model_tier = "fast"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        topic_context: str = (input_data.get("topic_context") or "").strip()
        domain: str = (input_data.get("domain") or "Artificial Intelligence").strip()
        current_resource_title: str = (input_data.get("current_resource_title") or "").strip()
        student_wish: str = (input_data.get("student_wish") or "").strip()
        learning_style: str = (input_data.get("learning_style") or "Hands-on").strip()
        cost_preference: str = (input_data.get("cost_preference") or "free").strip()
        curated_pool: List[Dict[str, Any]] = input_data.get("curated_pool", [])

        compact_pool = [
            {
                "id": r["id"],
                "title": r["title"],
                "type": r["resource_type"],
                "style": r["learning_style"],
                "skill": r["skill_tag"],
                "url": r["url"],
            }
            for r in curated_pool[:20]
        ]

        system_prompt = (
            "You are NEXORA's Resource Curator Agent. "
            "Recommend 3 genuine, high-signal learning resources matching the student's preferred learning style, "
            "budget, and customization request. Prefer official docs, interactive labs, MIT OCW, NPTEL, Kaggle, Hugging Face, "
            "freeCodeCamp, 3Blue1Brown, or GitHub study guides—never invent fake URLs."
        )
        user_prompt = (
            f"Domain: {domain}\n"
            f"Phase / Topics: {topic_context}\n"
            f"Resource Being Replaced/Improved: {current_resource_title or 'General Milestone Resources'}\n"
            f"Preferred Learning Style: {learning_style}\n"
            f"Budget Preference: {cost_preference}\n"
            f"Student's Custom Wish: {student_wish or 'Clearer, more practical learning resource'}\n\n"
            f"Verified Curated Pool (prefer these exact URLs if relevant):\n{json.dumps(compact_pool, indent=2)}\n\n"
            "Return 3 tailored replacement resource alternatives."
        )

        out = self.invoke_structured_llm(system_prompt, user_prompt, ResourceSwapOutput, temperature=0.35, max_tokens=1500)
        enriched = []
        for item in out.alternatives:
            d = item.model_dump()
            d["is_verified"] = check_url_verified(d["url"])
            enriched.append(d)
        return {"alternatives": enriched}
