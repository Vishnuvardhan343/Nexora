import json
from typing import Any, Dict, List
from urllib.parse import urlparse

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


class RankedJobItem(BaseModel):
    id: int
    match_score: int = Field(ge=0, le=100)
    missing_skills: List[str]
    is_genuine: bool = True
    reason: str


class JobRankingOutput(BaseModel):
    rankings: List[RankedJobItem]


def _is_valid_apply_url(url: str) -> bool:
    if not url:
        return False
    try:
        parsed = urlparse(url.strip())
        return parsed.scheme in ("http", "https") and bool(parsed.netloc)
    except Exception:
        return False


class JobAgent(BaseAgent):
    """LLM-powered agent that recommends genuine jobs & internships aligned with student skills and gap-filling goals."""

    agent_type = "job_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        student_skills: List[str] = [s.strip() for s in input_data.get("student_skills", []) if s.strip()]
        resume_skills: List[str] = [s.strip() for s in input_data.get("resume_skills", []) if s.strip()]
        target_role: str = (input_data.get("target_role") or "Software Engineer").strip()
        student_semester: int = int(input_data.get("semester") or 1)
        jobs: List[Dict[str, Any]] = input_data.get("jobs", [])

        # Pre-filter to ensure only postings with valid company, description, skills, and apply URL
        genuine_candidates = [
            j
            for j in jobs
            if j.get("company")
            and j.get("title")
            and j.get("description")
            and _is_valid_apply_url(j.get("apply_url", ""))
            and len(j.get("required_skills", [])) > 0
        ]

        if not genuine_candidates:
            return {"jobs": [], "total": 0}

        compact_jobs = [
            {
                "id": j["id"],
                "title": j.get("title"),
                "company": j.get("company"),
                "location": j.get("location"),
                "employment_type": j.get("employment_type"),
                "salary_range": j.get("salary_range"),
                "required_skills": j.get("required_skills", []),
                "description": (j.get("description") or "")[:220],
                "apply_url": j.get("apply_url"),
            }
            for j in genuine_candidates[:25]
        ]

        system_prompt = (
            "You are NEXORA's Genuine Jobs & Internships Matching Agent. "
            "Evaluate job and internship postings for a college student. "
            "Mark is_genuine=false ONLY for spam, scam, pyramid-scheme, or gibberish postings (e.g., 'easy money no skills'). "
            "Standard company career portals and job board URLs (e.g., linkedin.com/jobs, company careers) with clear technical requirements ARE genuine (is_genuine=true). "
            "For genuine postings, compute match_score (0-100), list the exact missing_skills the student needs, "
            "and write a clear, actionable 1-sentence reason explaining fit and readiness (prioritizing internships for early-semester students)."
        )
        user_prompt = (
            f"Student Profile:\n"
            f"- Current Semester: {student_semester}\n"
            f"- Target Role: {target_role}\n"
            f"- Profile Skills: {json.dumps(student_skills)}\n"
            f"- Resume Skills: {json.dumps(resume_skills)}\n\n"
            f"Candidate Jobs & Internships:\n{json.dumps(compact_jobs, indent=2)}\n\n"
            "Evaluate all postings and return structured rankings."
        )

        result = self.invoke_structured_llm(system_prompt, user_prompt, JobRankingOutput)
        rank_map = {r.id: r for r in result.rankings}

        ranked: List[Dict[str, Any]] = []
        for job in genuine_candidates:
            r = rank_map.get(job["id"])
            if r and r.is_genuine:
                ranked.append(
                    {
                        **job,
                        "match_score": r.match_score,
                        "missing_skills": r.missing_skills,
                        "reason": r.reason,
                    }
                )

        ranked.sort(key=lambda j: j["match_score"], reverse=True)
        return {"jobs": ranked, "total": len(ranked)}
