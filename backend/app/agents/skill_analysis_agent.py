import json
from typing import Any, Dict, List, TypedDict

from pydantic import BaseModel

from app.agents.base import BaseAgent


class SkillAnalysisState(TypedDict, total=False):
    exam_title: str
    domain: str
    target_role: str
    semester: int
    questions: List[Dict[str, Any]]
    answers: Dict[int, str]
    courses: List[Dict[str, Any]]
    certifications: List[Dict[str, Any]]
    overall_score: float
    correct_count: int
    total_questions: int
    skill_breakdown: List[Dict[str, Any]]
    question_review: List[Dict[str, Any]]
    strengths: List[str]
    weak_areas: List[str]
    recommended_courses: List[Dict[str, Any]]
    recommended_certifications: List[Dict[str, Any]]
    next_steps: List[str]


class SkillRecommendationOutput(BaseModel):
    strengths: List[str]
    weak_areas: List[str]
    recommended_course_ids: List[int]
    recommended_certification_ids: List[int]
    next_steps: List[str]


def _evaluate_answers(state: SkillAnalysisState) -> SkillAnalysisState:
    questions = state.get("questions", [])
    answers = state.get("answers", {})

    total = len(questions)
    correct_count = 0
    earned_marks = 0
    total_marks = 0
    skill_stats: Dict[str, Dict[str, int]] = {}
    question_review: List[Dict[str, Any]] = []

    for q in questions:
        qid = int(q["id"])
        raw_selected = (answers.get(qid) or "").strip()
        q_fmt = (q.get("question_format") or "mcq").lower()
        marks = max(1, int(q.get("marks") or 1))
        total_marks += marks
        tag = q.get("skill_tag", "General")

        is_correct = False
        display_selected = raw_selected or "Not Answered"
        display_correct = str(q.get("correct_option") or "")

        if q_fmt == "ordering":
            expected_steps = q.get("correct_steps") or []
            if not expected_steps:
                try:
                    expected_steps = json.loads(q.get("correct_answer") or "[]")
                except Exception:
                    expected_steps = []
            try:
                user_steps = json.loads(raw_selected) if raw_selected else []
            except Exception:
                user_steps = []
            is_correct = bool(expected_steps) and [s.strip() for s in user_steps] == [s.strip() for s in expected_steps]
            display_selected = " -> ".join(user_steps) if user_steps else "Not Answered"
            display_correct = " -> ".join(expected_steps)
        elif q_fmt == "matching":
            expected_pairs = q.get("correct_pairs") or {}
            if not expected_pairs:
                try:
                    expected_pairs = json.loads(q.get("correct_answer") or "{}")
                except Exception:
                    expected_pairs = {}
            try:
                user_pairs = json.loads(raw_selected) if raw_selected else {}
            except Exception:
                user_pairs = {}
            is_correct = bool(expected_pairs) and all(
                (user_pairs.get(k) or "").strip() == str(v).strip() for k, v in expected_pairs.items()
            )
            display_selected = json.dumps(user_pairs) if user_pairs else "Not Answered"
            display_correct = json.dumps(expected_pairs)
        else:
            selected = raw_selected.upper()
            correct_opt = str(q.get("correct_option") or "A").upper()
            is_correct = selected == correct_opt
            display_selected = selected or "Not Answered"
            display_correct = correct_opt

        if tag not in skill_stats:
            skill_stats[tag] = {"correct": 0, "total": 0}
        skill_stats[tag]["total"] += 1
        if is_correct:
            correct_count += 1
            earned_marks += marks
            skill_stats[tag]["correct"] += 1

        question_review.append(
            {
                "question_id": qid,
                "question_text": q["question_text"],
                "question_format": q_fmt,
                "marks": marks,
                "skill_tag": tag,
                "selected_option": display_selected,
                "correct_option": display_correct,
                "is_correct": is_correct,
                "explanation": q.get("explanation", ""),
            }
        )

    overall_score = round((earned_marks / total_marks) * 100, 1) if total_marks > 0 else 0.0
    skill_breakdown = []
    for tag, counts in skill_stats.items():
        pct = round((counts["correct"] / counts["total"]) * 100, 1) if counts["total"] else 0.0
        skill_breakdown.append(
            {
                "skill": tag,
                "score": pct,
                "correct": counts["correct"],
                "total": counts["total"],
            }
        )

    return {
        **state,
        "overall_score": overall_score,
        "correct_count": correct_count,
        "total_questions": total,
        "skill_breakdown": skill_breakdown,
        "question_review": question_review,
    }


class SkillAnalysisAgent(BaseAgent):
    """Evaluates mock exam attempts using LangGraph + LLM-driven diagnosis and recommendations."""

    agent_type = "skill_analysis_agent"
    model_tier = "fast"

    def _llm_diagnose_and_recommend(self, state: SkillAnalysisState) -> SkillAnalysisState:
        courses = state.get("courses", [])
        certs = state.get("certifications", [])
        domain_l = (state.get("domain") or "").lower()
        prioritized_courses = sorted(
            courses, key=lambda c: 1 if domain_l in (c.get("domain") or "").lower() else 0, reverse=True
        )
        prioritized_certs = sorted(
            certs, key=lambda c: 1 if domain_l in (c.get("skill_area") or "").lower() else 0, reverse=True
        )

        compact_courses = [
            {
                "id": c["id"],
                "title": c.get("title"),
                "domain": c.get("domain"),
                "level": c.get("level"),
                "skills": c.get("skills", []),
            }
            for c in prioritized_courses[:20]
        ]
        compact_certs = [
            {
                "id": c["id"],
                "title": c.get("title"),
                "skill_area": c.get("skill_area"),
                "level": c.get("level"),
                "price_type": c.get("price_type"),
            }
            for c in prioritized_certs[:20]
        ]

        system_prompt = (
            "You are NEXORA's Skill Analysis Agent. "
            "Given a student's mock exam results and skill breakdown, identify strengths and weak_areas, "
            "pick up to 3 recommended_course_ids and up to 3 recommended_certification_ids from the catalogs, "
            "and write 3-4 concrete, personalized next_steps to close their syllabus and industry gaps."
        )
        user_prompt = (
            f"Exam: {state.get('exam_title')} (Domain: {state.get('domain')})\n"
            f"Target Role: {state.get('target_role')}\n"
            f"Student Semester: {state.get('semester', 1)}\n"
            f"Overall Score: {state.get('overall_score')}% ({state.get('correct_count')}/{state.get('total_questions')})\n"
            f"Skill Breakdown:\n{json.dumps(state.get('skill_breakdown', []), indent=2)}\n\n"
            f"Available Courses:\n{json.dumps(compact_courses, indent=2)}\n\n"
            f"Available Certifications:\n{json.dumps(compact_certs, indent=2)}\n\n"
            "Return the structured skill analysis and recommendations."
        )

        llm_out = self.invoke_structured_llm(system_prompt, user_prompt, SkillRecommendationOutput)

        course_map = {c["id"]: c for c in courses}
        cert_map = {c["id"]: c for c in certs}

        rec_courses = [
            {
                "id": course_map[cid]["id"],
                "title": course_map[cid]["title"],
                "provider": course_map[cid]["provider"],
                "source_type": course_map[cid]["source_type"],
                "level": course_map[cid]["level"],
            }
            for cid in llm_out.recommended_course_ids
            if cid in course_map
        ][:3]

        rec_certs = [
            {
                "id": cert_map[cid]["id"],
                "title": cert_map[cid]["title"],
                "provider": cert_map[cid]["provider"],
                "price_type": cert_map[cid]["price_type"],
            }
            for cid in llm_out.recommended_certification_ids
            if cid in cert_map
        ][:3]

        return {
            **state,
            "strengths": llm_out.strengths,
            "weak_areas": llm_out.weak_areas,
            "recommended_courses": rec_courses,
            "recommended_certifications": rec_certs,
            "next_steps": llm_out.next_steps,
        }

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        from langgraph.graph import END, START, StateGraph

        initial_state: SkillAnalysisState = {
            "exam_title": input_data.get("exam_title", ""),
            "domain": input_data.get("domain", ""),
            "target_role": input_data.get("target_role", ""),
            "semester": int(input_data.get("semester") or 1),
            "questions": input_data.get("questions", []),
            "answers": input_data.get("answers", {}),
            "courses": input_data.get("courses", []),
            "certifications": input_data.get("certifications", []),
        }

        graph = StateGraph(SkillAnalysisState)
        graph.add_node("evaluate", _evaluate_answers)
        graph.add_node("diagnose_and_recommend", self._llm_diagnose_and_recommend)
        graph.add_edge(START, "evaluate")
        graph.add_edge("evaluate", "diagnose_and_recommend")
        graph.add_edge("diagnose_and_recommend", END)
        compiled = graph.compile()
        final_state = compiled.invoke(initial_state)

        return {
            "overall_score": final_state.get("overall_score", 0.0),
            "correct_count": final_state.get("correct_count", 0),
            "total_questions": final_state.get("total_questions", 0),
            "skill_breakdown": final_state.get("skill_breakdown", []),
            "strengths": final_state.get("strengths", []),
            "weak_areas": final_state.get("weak_areas", []),
            "recommended_courses": final_state.get("recommended_courses", []),
            "recommended_certifications": final_state.get("recommended_certifications", []),
            "next_steps": final_state.get("next_steps", []),
            "question_review": final_state.get("question_review", []),
        }
