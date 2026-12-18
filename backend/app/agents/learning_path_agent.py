import json
from typing import Any, Dict, List

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent
from app.agents.resource_curator_agent import check_url_verified


class ExternalResourceItem(BaseModel):
    title: str
    resource_type: str  # Documentation, Video, Interactive Lab, Article, Repo, Cheatsheet
    learning_style: str = "Hands-on"
    url: str
    why_useful: str


class LearningMilestone(BaseModel):
    phase_number: int
    week_range: str
    title: str
    syllabus_bridge: str
    industry_gap_filled: str
    topics: List[str]
    recommended_course_ids: List[int] = Field(default_factory=list)
    recommended_cert_ids: List[int] = Field(default_factory=list)
    recommended_resource_ids: List[int] = Field(default_factory=list)
    external_resources: List[ExternalResourceItem] = Field(default_factory=list)
    mini_project: str
    practice_exam_topic: str


class LearningPathOutput(BaseModel):
    path_title: str
    summary: str
    syllabus_gap_analysis: str
    ahead_of_syllabus_topics: List[str]
    milestones: List[LearningMilestone] = Field(min_length=2)
    study_schedule_tips: List[str]
    career_readiness_outcome: str


def _rank_candidates_by_relevance(
    items: List[Dict[str, Any]],
    interested_domain: str,
    custom_wish: str,
    student_dept_id: Any,
    limit: int,
    style_pref: str = "",
    cost_pref: str = "all",
) -> List[Dict[str, Any]]:
    """Pre-score catalog items by domain, dept, wish keywords, style & cost BEFORE prompt slicing."""
    domain_l = interested_domain.lower()
    wish_tokens = [w for w in custom_wish.lower().split() if len(w) > 2]

    def score(item: Dict[str, Any]) -> int:
        if cost_pref == "free" and (item.get("price_type") == "paid" or float(item.get("price") or 0) > 0):
            return -100
        s = 0
        item_domain = (item.get("domain") or item.get("skill_area") or "").lower()
        if domain_l in item_domain or item_domain in domain_l:
            s += 40
        if student_dept_id and item.get("department_id") == student_dept_id:
            s += 30
        if item.get("source_type") == "syllabus" or item.get("source_scope") == "faculty":
            s += 15
        if style_pref and (item.get("learning_style") or "").lower() == style_pref.lower():
            s += 20
        blob = f"{item.get('title', '')} {item.get('skill_tag', '')} {' '.join(item.get('skills', []))}".lower()
        s += sum(10 for tok in wish_tokens if tok in blob)
        return s

    filtered = [it for it in items if not (cost_pref == "free" and (it.get("price_type") == "paid" or float(it.get("price") or 0) > 0))]
    ranked = sorted(filtered or items, key=score, reverse=True)
    return ranked[:limit]


class LearningPathAgent(BaseAgent):
    """Creates personalized learning paths bridging current year, 2nd-year+ syllabus, verified resources & style preferences."""

    agent_type = "learning_path_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        student_semester: int = int(input_data.get("semester") or 1)
        student_year = (student_semester + 1) // 2
        branch: str = (input_data.get("branch") or "Computer Science").strip()
        department_id = input_data.get("department_id")
        target_role: str = (input_data.get("target_role") or "AI/ML Engineer").strip()
        interested_domain: str = (input_data.get("interested_domain") or "Artificial Intelligence").strip()
        custom_wish: str = (input_data.get("custom_wish") or "").strip()
        weekly_hours: int = max(2, min(40, int(input_data.get("weekly_hours") or 10)))
        student_skills: List[str] = input_data.get("student_skills", [])

        preferences: Dict[str, Any] = input_data.get("preferences") or {}
        learning_style: str = (preferences.get("learning_style") or "Balanced").strip()
        cost_preference: str = (preferences.get("cost_preference") or "all").strip()
        depth: str = (preferences.get("depth") or "Standard Mastery").strip()

        current_syllabus: List[Dict[str, Any]] = input_data.get("current_syllabus", [])
        upcoming_syllabus: List[Dict[str, Any]] = input_data.get("upcoming_syllabus", [])
        industry_trends: List[Dict[str, Any]] = input_data.get("industry_trends", [])
        courses: List[Dict[str, Any]] = input_data.get("courses", [])
        certifications: List[Dict[str, Any]] = input_data.get("certifications", [])
        curated_resources: List[Dict[str, Any]] = input_data.get("curated_resources", [])

        top_courses = _rank_candidates_by_relevance(
            courses, interested_domain, custom_wish, department_id, 25, cost_pref=cost_preference
        )
        top_certs = _rank_candidates_by_relevance(
            certifications, interested_domain, custom_wish, department_id, 20, cost_pref=cost_preference
        )
        top_resources = _rank_candidates_by_relevance(
            curated_resources, interested_domain, custom_wish, department_id, 25, style_pref=learning_style
        )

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
            }
            for c in top_courses
        ]
        compact_certs = [
            {
                "id": c["id"],
                "title": c.get("title"),
                "provider": c.get("provider"),
                "skill_area": c.get("skill_area"),
                "level": c.get("level"),
                "price_type": c.get("price_type"),
            }
            for c in top_certs
        ]
        compact_resources = [
            {
                "id": r["id"],
                "title": r.get("title"),
                "type": r.get("resource_type"),
                "style": r.get("learning_style"),
                "skill": r.get("skill_tag"),
                "scope": r.get("source_scope"),
                "url": r.get("url"),
            }
            for r in top_resources
        ]

        system_prompt = (
            "You are NEXORA's Personalized Learning Path & Curriculum Bridge Agent. "
            "College syllabi are often incomplete or lag behind industry updates, AND ambitious students (such as 1st-year students) "
            "often want to learn a domain whose formal courses appear in 2nd-year (Sem 3-4) or later semesters.\n"
            "Your job:\n"
            "1. Analyze current semester vs upcoming-year (2nd-year+) faculty syllabi (including units, lessons, and topics).\n"
            "2. Explicitly bridge 2nd-year / ahead-of-syllabus topics into `ahead_of_syllabus_topics` and phase milestones.\n"
            "3. Tailor resources to the student's preferences (learning style, free vs paid budget, quick vs deep pace). "
            "Prefer picking verified `recommended_resource_ids` from the Curated Resources Pool, plus verified official docs/labs.\n"
            "4. Recommend matching course IDs, certification IDs, mini-projects, and dynamic practice exam topics."
        )

        user_prompt = (
            f"Student Profile:\n"
            f"- Academic Year: Year {student_year} (Semester {student_semester}), Branch: {branch}\n"
            f"- Interested Domain: {interested_domain}, Target Role: {target_role}\n"
            f"- Custom Goal: {custom_wish or 'Master domain, bridge syllabus gaps, and become internship-ready'}\n"
            f"- Preferences: Style={learning_style}, Budget={cost_preference}, Depth={depth}, Weekly Hours={weekly_hours}\n"
            f"- Current Skills: {json.dumps(student_skills)}\n\n"
            f"Current Semester Syllabus:\n{json.dumps(current_syllabus[:10], indent=1)}\n\n"
            f"Higher-Year (2nd Year+) Syllabus:\n{json.dumps(upcoming_syllabus[:12], indent=1)}\n\n"
            f"Industry Requirements:\n{json.dumps(industry_trends[:10], indent=1)}\n\n"
            f"Courses Pool:\n{json.dumps(compact_courses, indent=1)}\n\n"
            f"Certifications Pool:\n{json.dumps(compact_certs, indent=1)}\n\n"
            f"Verified Curated Resources Pool (prefer referencing IDs via recommended_resource_ids):\n{json.dumps(compact_resources, indent=1)}\n\n"
            "Generate a 3-to-5 phase personalized learning path & study plan."
        )

        result = self.invoke_structured_llm(
            system_prompt,
            user_prompt,
            LearningPathOutput,
            temperature=0.25,
            max_tokens=4500,
        )

        course_map = {c["id"]: c for c in courses}
        cert_map = {c["id"]: c for c in certifications}
        res_map = {r["id"]: r for r in curated_resources}

        enriched_milestones: List[Dict[str, Any]] = []
        for m in result.milestones:
            m_dict = m.model_dump()
            m_dict["recommended_courses"] = [
                course_map[cid] for cid in m.recommended_course_ids if cid in course_map
            ]
            m_dict["recommended_certifications"] = [
                cert_map[cid] for cid in m.recommended_cert_ids if cid in cert_map
            ]

            merged_ext: List[Dict[str, Any]] = []
            seen_urls = set()
            for rid in m.recommended_resource_ids:
                r = res_map.get(rid)
                if r and r["url"] not in seen_urls:
                    seen_urls.add(r["url"])
                    merged_ext.append(
                        {
                            "resource_id": r["id"],
                            "title": r["title"],
                            "resource_type": r["resource_type"],
                            "learning_style": r.get("learning_style", "Hands-on"),
                            "url": r["url"],
                            "why_useful": r.get("description") or f"Curated {r['skill_tag']} resource",
                            "is_verified": bool(r.get("is_verified", True)),
                            "source_scope": r.get("source_scope", "curated"),
                        }
                    )
            for ext in m_dict.get("external_resources", []):
                if ext["url"] not in seen_urls:
                    seen_urls.add(ext["url"])
                    merged_ext.append(
                        {
                            **ext,
                            "is_verified": check_url_verified(ext["url"]),
                            "source_scope": "ai_suggested",
                        }
                    )
            m_dict["external_resources"] = merged_ext
            enriched_milestones.append(m_dict)

        return {
            "path_title": result.path_title,
            "summary": result.summary,
            "syllabus_gap_analysis": result.syllabus_gap_analysis,
            "ahead_of_syllabus_topics": result.ahead_of_syllabus_topics,
            "milestones": enriched_milestones,
            "study_schedule_tips": result.study_schedule_tips,
            "career_readiness_outcome": result.career_readiness_outcome,
            "student_year": student_year,
            "student_semester": student_semester,
            "interested_domain": interested_domain,
            "weekly_hours": weekly_hours,
            "preferences": {
                "learning_style": learning_style,
                "cost_preference": cost_preference,
                "depth": depth,
            },
        }
