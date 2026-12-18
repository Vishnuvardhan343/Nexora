import json
from typing import Any, Dict, List

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


class RankedCourseItem(BaseModel):
    id: int
    match_score: int = Field(ge=0, le=100)
    reason: str


class CourseRankingOutput(BaseModel):
    rankings: List[RankedCourseItem]


class CourseAgent(BaseAgent):
    """LLM-powered agent that ranks syllabus & external courses to fill curriculum and industry gaps."""

    agent_type = "course_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        student_skills: List[str] = input_data.get("student_skills", [])
        target_role: str = (input_data.get("target_role") or "Software Engineer").strip()
        student_semester: int = int(input_data.get("semester") or 1)
        syllabus_gaps: List[str] = input_data.get("syllabus_gaps", [])
        keyword: str = (input_data.get("search_keyword") or "").strip().lower()
        domain_filter: str = (input_data.get("domain_filter") or "").strip().lower()
        level_filter: str = (input_data.get("level_filter") or "").strip().lower()
        courses: List[Dict[str, Any]] = input_data.get("courses", [])

        # Apply explicit UI filters before sending to the LLM
        filtered: List[Dict[str, Any]] = []
        for course in courses:
            domain = course.get("domain", "")
            level = course.get("level", "")
            skills = course.get("skills", [])
            if domain_filter and domain_filter != "all" and domain.lower() != domain_filter:
                continue
            if level_filter and level_filter != "all" and level.lower() != level_filter:
                continue
            if keyword:
                haystack = f"{course.get('title', '')} {course.get('description', '')} {domain} {' '.join(skills)} {course.get('provider', '')}".lower()
                if keyword not in haystack:
                    continue
            filtered.append(course)

        if not filtered:
            return {"courses": [], "total": 0}

        compact_courses = [
            {
                "id": c["id"],
                "title": c.get("title"),
                "provider": c.get("provider"),
                "domain": c.get("domain"),
                "level": c.get("level"),
                "source_type": c.get("source_type"),
                "price_type": c.get("price_type"),
                "skills": c.get("skills", []),
                "description": (c.get("description") or "")[:200],
            }
            for c in filtered[:30]
        ]

        system_prompt = (
            "You are NEXORA's Course Recommendation Agent. "
            "Your goal is to rank college syllabus courses and external industry courses for a student "
            "so they can master their curriculum AND fill modern industry gaps behind their college syllabus. "
            "If the student is in an early semester (e.g., 1st year / sem 1-2) and shows interest in an advanced domain, "
            "prioritize foundational-to-intermediate courses that bridge into 2nd-year syllabus topics."
        )
        user_prompt = (
            f"Student Profile:\n"
            f"- Current Semester: {student_semester}\n"
            f"- Target Role: {target_role}\n"
            f"- Current Skills: {json.dumps(student_skills)}\n"
            f"- Identified Syllabus/Industry Gaps: {json.dumps(syllabus_gaps)}\n\n"
            f"Candidate Courses:\n{json.dumps(compact_courses, indent=2)}\n\n"
            "Rank ALL candidate courses by relevance (match_score 0-100) and give a concise 1-sentence personalized reason for each."
        )

        result = self.invoke_structured_llm(system_prompt, user_prompt, CourseRankingOutput)
        rank_map = {r.id: r for r in result.rankings}

        ranked: List[Dict[str, Any]] = []
        for c in filtered:
            r = rank_map.get(c["id"])
            if r:
                ranked.append({**c, "match_score": r.match_score, "reason": r.reason})

        ranked.sort(key=lambda item: (item["match_score"], item.get("rating", 0)), reverse=True)
        return {"courses": ranked, "total": len(ranked)}
