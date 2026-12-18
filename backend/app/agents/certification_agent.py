import json
from typing import Any, Dict, List

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


class RankedCertificationItem(BaseModel):
    id: int
    match_score: int = Field(ge=0, le=100)
    reason: str


class CertificationRankingOutput(BaseModel):
    rankings: List[RankedCertificationItem]


class CertificationAgent(BaseAgent):
    """LLM-powered agent that matches student skill gaps and target role against certifications."""

    agent_type = "certification_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        student_skills: List[str] = input_data.get("student_skills", [])
        skill_gaps: List[str] = input_data.get("skill_gaps", [])
        target_role: str = (input_data.get("target_role") or "Software Engineer").strip()
        student_semester: int = int(input_data.get("semester") or 1)
        certifications: List[Dict[str, Any]] = input_data.get("certifications", [])

        if not certifications:
            return {"certifications": [], "total": 0}

        compact_certs = [
            {
                "id": c["id"],
                "title": c.get("title"),
                "provider": c.get("provider"),
                "skill_area": c.get("skill_area"),
                "level": c.get("level"),
                "price_type": c.get("price_type"),
                "duration": c.get("duration"),
            }
            for c in certifications[:30]
        ]

        system_prompt = (
            "You are NEXORA's Certification Advisor Agent. "
            "Rank industry certifications (free and paid) that best validate the student's missing skills, "
            "bridge gaps behind their college syllabus, and strengthen employability for their target role."
        )
        user_prompt = (
            f"Student Context:\n"
            f"- Semester: {student_semester}\n"
            f"- Target Role: {target_role}\n"
            f"- Current Skills: {json.dumps(student_skills)}\n"
            f"- Skill & Syllabus Gaps: {json.dumps(skill_gaps)}\n\n"
            f"Certifications Catalog:\n{json.dumps(compact_certs, indent=2)}\n\n"
            "Return rankings for all provided certification IDs with match_score (0-100) and a concise 1-sentence reason."
        )

        result = self.invoke_structured_llm(system_prompt, user_prompt, CertificationRankingOutput)
        rank_map = {r.id: r for r in result.rankings}

        ranked: List[Dict[str, Any]] = []
        for cert in certifications:
            r = rank_map.get(cert["id"])
            if r:
                ranked.append({**cert, "match_score": r.match_score, "reason": r.reason})

        ranked.sort(key=lambda item: item["match_score"], reverse=True)
        return {"certifications": ranked, "total": len(ranked)}
