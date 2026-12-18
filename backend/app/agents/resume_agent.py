import json
import re
from typing import Any, Dict, List, Optional, Set, Tuple

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


ROLE_CORE_KEYWORDS: Dict[str, List[str]] = {
    "AI/ML Engineer": [
        "Python",
        "PyTorch",
        "Machine Learning",
        "Deep Learning",
        "Scikit-learn",
        "SQL",
        "FastAPI",
        "Docker",
        "Git",
        "RAG",
    ],
    "Full Stack Developer": [
        "JavaScript",
        "TypeScript",
        "React",
        "Node.js",
        "Python",
        "SQL",
        "REST APIs",
        "Git",
        "Docker",
        "Testing",
    ],
    "Backend Engineer": [
        "Python",
        "FastAPI",
        "SQL",
        "PostgreSQL",
        "REST APIs",
        "Redis",
        "Docker",
        "Git",
        "Authentication",
        "Testing",
    ],
    "Data Scientist": [
        "Python",
        "SQL",
        "Pandas",
        "NumPy",
        "Scikit-learn",
        "Machine Learning",
        "Statistics",
        "Data Visualization",
        "Feature Engineering",
        "Git",
    ],
    "Cloud Engineer": [
        "AWS",
        "Docker",
        "Kubernetes",
        "Linux",
        "CI/CD",
        "Terraform",
        "Networking",
        "Python",
        "Monitoring",
        "Git",
    ],
    "MLOps Engineer": [
        "Python",
        "Docker",
        "Kubernetes",
        "PyTorch",
        "CI/CD",
        "FastAPI",
        "MLflow",
        "Linux",
        "Monitoring",
        "Git",
    ],
    "Cybersecurity Analyst": [
        "Network Security",
        "Linux",
        "OWASP",
        "SIEM",
        "Python",
        "Vulnerability Assessment",
        "Incident Response",
        "Cryptography",
        "IAM",
        "Firewalls",
    ],
}

TECH_LEXICON: List[str] = [
    "Python",
    "Java",
    "C++",
    "JavaScript",
    "TypeScript",
    "React",
    "Next.js",
    "Node.js",
    "FastAPI",
    "Django",
    "Flask",
    "PyTorch",
    "TensorFlow",
    "Scikit-learn",
    "Machine Learning",
    "Deep Learning",
    "NLP",
    "Transformers",
    "RAG",
    "LLM",
    "SQL",
    "PostgreSQL",
    "MySQL",
    "SQLite",
    "MongoDB",
    "Redis",
    "Docker",
    "Kubernetes",
    "AWS",
    "Azure",
    "GCP",
    "Terraform",
    "CI/CD",
    "Linux",
    "Git",
    "REST APIs",
    "GraphQL",
    "Microservices",
    "Pandas",
    "NumPy",
    "MLOps",
    "MLflow",
    "Spark",
    "Kafka",
    "OWASP",
    "Testing",
    "Pytest",
]

KEYWORD_ALIASES: Dict[str, List[str]] = {
    "scikit-learn": ["sklearn", "scikit learn"],
    "rest apis": ["rest api", "restful", "restful api", "fastapi"],
    "ci/cd": ["cicd", "ci cd", "github actions", "jenkins"],
    "rag": ["retrieval augmented generation", "retrieval-augmented generation"],
    "nlp": ["natural language processing"],
    "sql": ["postgresql", "mysql", "sqlite"],
    "aws": ["amazon web services"],
    "gcp": ["google cloud", "google cloud platform"],
    "testing": ["pytest", "unit testing", "jest", "integration testing"],
    "data visualization": ["matplotlib", "seaborn", "tableau", "power bi", "recharts"],
    "monitoring": ["prometheus", "grafana", "cloudwatch", "logging"],
    "network security": ["networking", "tcp/ip", "wireshark", "ids/ips"],
    "authentication": ["jwt", "oauth", "oauth2", "rbac"],
}

ACTION_VERBS: Set[str] = {
    "architected",
    "automated",
    "built",
    "created",
    "configured",
    "deployed",
    "designed",
    "developed",
    "engineered",
    "evaluated",
    "implemented",
    "improved",
    "integrated",
    "launched",
    "led",
    "managed",
    "migrated",
    "modeled",
    "optimized",
    "reduced",
    "refactored",
    "scaled",
    "secured",
    "streamlined",
    "tested",
    "trained",
}


def _resume_full_text_and_skills(content: Dict[str, Any]) -> Tuple[str, Set[str]]:
    personal = content.get("personal") or {}
    parts: List[str] = [
        str(personal.get("summary") or ""),
    ]
    skills = [str(s).strip() for s in (content.get("skills") or []) if str(s).strip()]
    parts.extend(skills)
    for edu in content.get("education") or []:
        parts.extend([str(edu.get("degree") or ""), str(edu.get("institution") or "")])
    for proj in content.get("projects") or []:
        parts.extend([str(proj.get("title") or ""), str(proj.get("tech_stack") or ""), str(proj.get("description") or "")])
    for exp in content.get("experience") or []:
        parts.extend([str(exp.get("role") or ""), str(exp.get("company") or ""), str(exp.get("description") or "")])
    for cert in content.get("certifications") or []:
        parts.extend([str(cert.get("name") or ""), str(cert.get("issuer") or "")])

    haystack = " \n ".join(parts).lower()
    skills_lower = {s.lower() for s in skills}
    return haystack, skills_lower


def _contains_keyword(haystack_lower: str, skills_lower: Set[str], kw: str) -> bool:
    k_low = kw.strip().lower()
    if not k_low:
        return False
    variants = [k_low] + KEYWORD_ALIASES.get(k_low, [])
    for var in variants:
        if var in skills_lower:
            return True
        if any(c in var for c in "+/#"):
            pattern = rf"(?<![a-z0-9]){re.escape(var)}(?![a-z0-9])"
            if re.search(pattern, haystack_lower):
                return True
        else:
            pattern = rf"\b{re.escape(var)}\b"
            if re.search(pattern, haystack_lower):
                return True
    return False


def _canonical_role_keywords(target_role: str) -> List[str]:
    role_clean = (target_role or "AI/ML Engineer").strip()
    if role_clean in ROLE_CORE_KEYWORDS:
        return list(ROLE_CORE_KEYWORDS[role_clean])
    role_low = role_clean.lower()
    for name, kws in ROLE_CORE_KEYWORDS.items():
        if name.lower() in role_low or any(tok in role_low for tok in name.lower().split()):
            return list(kws)
    return ["Python", "Git", "SQL", "REST APIs", "Docker", "Linux", "Testing", "Cloud", "System Design", "CI/CD"]


def extract_jd_keywords(job_description: str) -> List[str]:
    jd_low = (job_description or "").lower()
    if not jd_low.strip():
        return []
    found: List[str] = []
    for tok in TECH_LEXICON:
        if _contains_keyword(jd_low, set(), tok):
            found.append(tok)
    return found[:12]


def evaluate_resume_ats_deterministic(
    content: Dict[str, Any],
    target_role: str,
    job_description: str = "",
    anchor_keywords: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Compute a strictly monotonic, transparent 0-100 ATS score anchored to target role & optional JD."""
    haystack_lower, skills_lower = _resume_full_text_and_skills(content)

    # Build a stable role benchmark (NEVER shifts downward when you add missing keywords!)
    benchmark: List[str] = _canonical_role_keywords(target_role)
    seen_low = {k.lower() for k in benchmark}
    for ak in anchor_keywords or []:
        clean_ak = str(ak or "").strip()
        if clean_ak and clean_ak.lower() not in seen_low and len(benchmark) < 12:
            benchmark.append(clean_ak)
            seen_low.add(clean_ak.lower())

    matched_keywords: List[str] = []
    missing_keywords: List[str] = []
    for kw in benchmark:
        if _contains_keyword(haystack_lower, skills_lower, kw):
            matched_keywords.append(kw)
        else:
            missing_keywords.append(kw)

    # 1. Keyword Alignment (0-45 pts)
    kw_score = round((len(matched_keywords) / max(len(benchmark), 1)) * 45)

    # 2. Section Completeness (0-30 pts)
    personal = content.get("personal") or {}
    comp_score = 0
    if str(personal.get("full_name") or "").strip():
        comp_score += 2
    if str(personal.get("email") or "").strip():
        comp_score += 2
    if any(str(personal.get(f) or "").strip() for f in ("phone", "linkedin", "github")):
        comp_score += 2

    summary_words = len(re.findall(r"\w+", str(personal.get("summary") or "")))
    if summary_words >= 25:
        comp_score += 8
    elif summary_words >= 12:
        comp_score += 6
    elif summary_words >= 4:
        comp_score += 3

    valid_edu = [e for e in (content.get("education") or []) if str(e.get("degree") or "").strip() or str(e.get("institution") or "").strip()]
    if valid_edu:
        comp_score += 5

    skill_count = len(skills_lower)
    if skill_count >= 8:
        comp_score += 5
    elif skill_count >= 5:
        comp_score += 4
    elif skill_count >= 3:
        comp_score += 3
    elif skill_count >= 1:
        comp_score += 1

    valid_projs = [p for p in (content.get("projects") or []) if str(p.get("title") or "").strip()]
    detailed_projs = [p for p in valid_projs if len(re.findall(r"\w+", str(p.get("description") or ""))) >= 12]
    if len(detailed_projs) >= 2:
        comp_score += 4
    elif len(detailed_projs) >= 1 or len(valid_projs) >= 1:
        comp_score += 2

    valid_exp = [e for e in (content.get("experience") or []) if str(e.get("role") or "").strip()]
    valid_certs = [c for c in (content.get("certifications") or []) if str(c.get("name") or "").strip()]
    if valid_exp or valid_certs:
        comp_score += 2

    # 3. Impact & Bullet Engineering Depth (0-25 pts)
    narrative_parts = [str(personal.get("summary") or "")]
    for p in content.get("projects") or []:
        narrative_parts.append(str(p.get("description") or ""))
    for e in content.get("experience") or []:
        narrative_parts.append(str(e.get("description") or ""))
    narrative_text = "\n".join(narrative_parts)
    narrative_low = narrative_text.lower()
    narrative_words = set(re.findall(r"[a-z]+", narrative_low))

    action_hits = len(narrative_words.intersection(ACTION_VERBS))
    action_pts = min(10, action_hits * 2)

    bullet_lines = [ln for ln in narrative_text.splitlines() if ln.strip().startswith(("•", "-", "*"))]
    tech_stacked_projs = sum(1 for p in valid_projs if str(p.get("tech_stack") or "").strip())
    depth_pts = min(10, len(bullet_lines) * 2 + tech_stacked_projs * 2)

    context_matches = sum(1 for kw in benchmark if _contains_keyword(narrative_low, set(), kw))
    context_pts = min(5, context_matches)

    impact_score = min(25, action_pts + depth_pts + context_pts)
    total_score = max(0, min(100, kw_score + comp_score + impact_score))

    # Optional Job Description match computation
    jd_keywords = extract_jd_keywords(job_description)
    jd_matched: List[str] = []
    jd_missing: List[str] = []
    jd_match_score: Optional[int] = None
    if jd_keywords:
        for jk in jd_keywords:
            if _contains_keyword(haystack_lower, skills_lower, jk):
                jd_matched.append(jk)
            else:
                jd_missing.append(jk)
        jd_kw_ratio = len(jd_matched) / len(jd_keywords)
        jd_match_score = max(0, min(100, round(jd_kw_ratio * 70 + (comp_score / 30) * 15 + (impact_score / 25) * 15)))

    return {
        "ats_score": total_score,
        "target_role": target_role,
        "matched_keywords": matched_keywords,
        "missing_keywords": missing_keywords,
        "breakdown": {
            "keywords": kw_score,
            "keywords_max": 45,
            "completeness": comp_score,
            "completeness_max": 30,
            "impact": impact_score,
            "impact_max": 25,
        },
        "jd_match_score": jd_match_score,
        "jd_matched_keywords": jd_matched,
        "missing_jd_keywords": jd_missing,
    }


class ResumeTipsOutput(BaseModel):
    suggestions: List[str] = Field(min_length=3, max_length=5)


class DraftedProjectSuggestion(BaseModel):
    title: str
    tech_stack: str
    description: str


class SectionRewriteSuggestion(BaseModel):
    index: int
    title: str
    rewritten_description: str


class ResumeAssistOutput(BaseModel):
    summary: str = ""
    skills_to_add: List[str] = Field(default_factory=list)
    rewritten_description: str = ""
    drafted_projects: List[DraftedProjectSuggestion] = Field(default_factory=list)
    section_rewrites: List[SectionRewriteSuggestion] = Field(default_factory=list)
    jd_match_score: Optional[int] = Field(default=None, ge=0, le=100)
    missing_jd_keywords: List[str] = Field(default_factory=list)
    rationale: str = ""
    tips: List[str] = Field(default_factory=list)


class ResumeAgent(BaseAgent):
    """Hybrid deterministic-anchored + LLM qualitative ATS Resume Evaluator."""

    agent_type = "resume_agent"
    model_tier = "fast"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        content: Dict[str, Any] = input_data.get("resume_content", {})
        target_role: str = (input_data.get("target_role") or "AI/ML Engineer").strip()
        syllabus_skills: List[str] = input_data.get("syllabus_skills", [])
        job_description: str = (input_data.get("job_description") or "").strip()
        anchor_keywords: List[str] = input_data.get("anchor_keywords") or []

        det = evaluate_resume_ats_deterministic(
            content=content,
            target_role=target_role,
            job_description=job_description,
            anchor_keywords=anchor_keywords,
        )

        # Deterministic actionable tips if LLM fails or rate-limits during save
        fallback_tips: List[str] = []
        if det["missing_keywords"]:
            fallback_tips.append(f"Add missing core skills you know: {', '.join(det['missing_keywords'][:4])}.")
        if len(str((content.get("personal") or {}).get("summary") or "").split()) < 20:
            fallback_tips.append("Write a concise 2-3 sentence Professional Summary mentioning your target role and tech stack.")
        if len(content.get("projects") or []) < 2:
            fallback_tips.append("Include at least 2 technical projects with action-verb impact bullets and tech stacks.")
        if not fallback_tips:
            fallback_tips.append("Keep bullet points concise (Action + Stack + Outcome) tailored to your target job description.")

        suggestions = fallback_tips
        try:
            system_prompt = (
                "You are NEXORA's ATS Resume Coach. Given the computed ATS rubric breakdown and missing keywords, "
                "provide 3-5 specific, encouraging, actionable suggestions to lift the student's score further."
            )
            user_prompt = (
                f"Target Role: {target_role}\n"
                f"Computed ATS Score: {det['ats_score']}/100 (Breakdown: {json.dumps(det['breakdown'])})\n"
                f"Matched Keywords: {json.dumps(det['matched_keywords'])}\n"
                f"Missing Keywords: {json.dumps(det['missing_keywords'])}\n"
                f"Syllabus Skills: {json.dumps(syllabus_skills)}\n"
                f"Resume Summary/Projects Count: {len(str((content.get('personal') or {}).get('summary') or '').split())} words summary, "
                f"{len(content.get('projects') or [])} projects, {len(content.get('experience') or [])} experiences.\n"
                "Return 3-5 concrete suggestions."
            )
            llm_out = self.invoke_structured_llm(system_prompt, user_prompt, ResumeTipsOutput, temperature=0.0, max_tokens=1000)
            suggestions = llm_out.suggestions
        except Exception:
            pass

        return {
            "ats_score": det["ats_score"],
            "target_role": target_role,
            "matched_keywords": det["matched_keywords"],
            "missing_keywords": det["missing_keywords"],
            "breakdown": det["breakdown"],
            "jd_match_score": det["jd_match_score"],
            "missing_jd_keywords": det["missing_jd_keywords"],
            "suggestions": suggestions,
        }


class ResumeAssistantAgent(BaseAgent):
    """Grounded AI Resume Copilot that drafts summaries, rewrites bullet points, and tailors resumes to JDs."""

    agent_type = "resume_agent"
    model_tier = "fast"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        mode: str = (input_data.get("mode") or "rewrite_summary").strip()
        target_role: str = (input_data.get("target_role") or "AI/ML Engineer").strip()
        content: Dict[str, Any] = input_data.get("resume_content", {})
        nexora_ctx: Dict[str, Any] = input_data.get("nexora_context", {})
        job_description: str = (input_data.get("job_description") or "").strip()
        instruction: str = (input_data.get("instruction") or "").strip()
        item: Optional[Dict[str, Any]] = input_data.get("item")

        det_jd = None
        if mode == "tailor_jd" and job_description:
            det_jd = evaluate_resume_ats_deterministic(content, target_role, job_description=job_description)

        mode_instructions = {
            "auto_draft": (
                "Mode: AUTO_DRAFT FROM NEXORA PROGRESS.\n"
                "- Write a crisp 2-3 sentence ATS `summary` tailored to the student's target role, academic year/branch, and verified skills.\n"
                "- Populate `skills_to_add` strictly with verified skills from `nexora_context` (skills, passed exams, courses/milestones) not already in resume skills.\n"
                "- If the resume currently has fewer than 2 projects, propose 1-2 honest `drafted_projects` directly derived from `nexora_context` completed AI courses or learning path milestones (marked clearly as starter drafts for review). Leave `rewritten_description` empty."
            ),
            "rewrite_summary": (
                "Mode: REWRITE_SUMMARY.\n"
                "- Craft or polish `summary` into 2-3 crisp ATS sentences (45-65 words) emphasizing the target role, preserving the student's existing strong technical skills, and using strong engineering action verbs.\n"
                "- Leave `drafted_projects` and `section_rewrites` empty."
            ),
            "enhance_item": (
                "Mode: ENHANCE_ITEM (Project or Experience impact bullet rewrite).\n"
                "- Rewrite `item` into 2-3 tight, high-impact ATS bullet lines separated by '\\n' starting with '• ' using Action Verb (e.g., Built, Engineered, Deployed, Implemented, Optimized) + Technical Stack + Engineering Outcome.\n"
                "- Put the final bullets in `rewritten_description` and explain why in `rationale`. Leave `summary`, `drafted_projects`, and `section_rewrites` empty."
            ),
            "tailor_jd": (
                "Mode: TAILOR_TO_JOB_DESCRIPTION.\n"
                "- Compare the student's resume JSON and NEXORA context against the pasted Job Description.\n"
                "- Write a JD-tailored `summary` (45-65 words) preserving existing relevant technical skills from the student's resume while highlighting alignment to the JD.\n"
                "- Suggest `skills_to_add` prioritizing core target role & JD skills not yet listed in resume skills.\n"
                "- Populate `section_rewrites` (rewritten bullet points using '• ' + strong engineering action verbs for existing projects) and provide 2-4 practical `tips`."
            ),
        }.get(mode, "Assist honestly with the requested resume edit.")

        system_prompt = (
            "You are NEXORA's Grounded AI Resume Copilot for university students and fresh graduates.\n"
            "STRICT FACTUAL INTEGRITY RULES:\n"
            "- NEVER invent fake employers, internships, degrees, GPAs, certifications, or fabricated numeric percentages unless the user explicitly provided that number.\n"
            "- Keep all suggestions strictly grounded in the provided resume JSON, student's verified NEXORA profile/courses/exams, and any pasted job description.\n\n"
            f"{mode_instructions}"
        )

        prompt_parts = [
            f"Target Role: {target_role}",
            f"Student Verified NEXORA Context:\n{json.dumps(nexora_ctx, indent=1)[:2200]}",
            f"Current Resume JSON:\n{json.dumps(content, indent=1)[:3200]}",
        ]
        if item:
            prompt_parts.append(f"Item to Rewrite:\n{json.dumps(item, indent=1)}")
        if job_description:
            prompt_parts.append(f"Target Job / Internship Description:\n{job_description[:2800]}")
        if instruction:
            prompt_parts.append(f"Student Instruction / Emphasis:\n{instruction[:500]}")

        user_prompt = "\n\n".join(prompt_parts) + "\n\nReturn structured JSON matching ResumeAssistOutput."
        result = self.invoke_structured_llm(
            system_prompt,
            user_prompt,
            ResumeAssistOutput,
            temperature=0.2,
            max_tokens=2800,
        )
        out = result.model_dump()
        if det_jd and det_jd.get("jd_match_score") is not None:
            out["jd_match_score"] = det_jd["jd_match_score"]
            if det_jd.get("missing_jd_keywords"):
                out["missing_jd_keywords"] = det_jd["missing_jd_keywords"]
        return {"mode": mode, **out}
