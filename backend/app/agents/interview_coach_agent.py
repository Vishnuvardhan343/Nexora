from typing import Any, Dict, List
from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


class InterviewQuestionOut(BaseModel):
    question: str
    star_tip: str
    focus_skills: List[str] = Field(default_factory=list)


class InterviewEvaluationOut(BaseModel):
    clarity_score: int = Field(ge=0, le=100)
    star_score: int = Field(ge=0, le=100)
    confidence_score: int = Field(ge=0, le=100)
    overall_score: int = Field(ge=0, le=100)
    strengths: List[str] = Field(default_factory=list)
    improvements: List[str] = Field(default_factory=list)
    sharper_version: str


class InterviewCoachAgent(BaseAgent):
    """Generates role-targeted mock interview questions and scores answers using the STAR + Clarity rubric."""

    agent_type = "interview_coach_agent"
    model_tier = "fast"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        action = (input_data.get("action") or "question").strip().lower()
        target_role = (input_data.get("target_role") or "Software Developer").strip()
        round_type = (input_data.get("round_type") or "HR / Behavioral").strip()

        if action == "evaluate":
            return self._evaluate_answer(
                target_role=target_role,
                round_type=round_type,
                question=str(input_data.get("question") or ""),
                answer_text=str(input_data.get("answer_text") or ""),
            )
        return self._generate_question(target_role=target_role, round_type=round_type)

    def _generate_question(self, target_role: str, round_type: str) -> Dict[str, Any]:
        system_prompt = (
            "You are NEXORA's Campus Placement & Interview Coach Agent. "
            "Generate ONE realistic interview question tailored to the target role and round type, "
            "plus a concise STAR-method tip and 2-3 soft/communication skills being tested."
        )
        user_prompt = f"Target Role: {target_role}\nRound Type: {round_type}"
        try:
            res = self.call_structured_llm(system_prompt, user_prompt, InterviewQuestionOut, temperature=0.4)
            return res.model_dump()
        except Exception:
            if "technical" in round_type.lower():
                q = f"Explain a core technical concept or architecture decision you would make as a {target_role} when scaling a slow API."
                tip = "State the bottleneck first, compare 2 trade-offs, and conclude with measurable impact."
                skills = ["Technical Clarity", "Trade-off Reasoning", "Concise Communication"]
            elif "project" in round_type.lower():
                q = f"Walk me through your strongest project relevant to a {target_role} role. What broke, and how did you fix it?"
                tip = "Spend 20% on context, 50% on your specific engineering actions, and 30% on metrics/results."
                skills = ["Project Storytelling", "Ownership", "Impact Framing"]
            else:
                q = f"Tell me about a time you faced a tight deadline or team disagreement while working on a {target_role}-style task."
                tip = "Use STAR: Situation (1 sentence), Task, your specific Action, and measurable Result."
                skills = ["STAR Structure", "Team Collaboration", "Conflict Resolution"]
            return {"question": q, "star_tip": tip, "focus_skills": skills}

    def _evaluate_answer(
        self, target_role: str, round_type: str, question: str, answer_text: str
    ) -> Dict[str, Any]:
        system_prompt = (
            "You are NEXORA's Interview Evaluation Coach. Score the candidate's answer (0-100) on:\n"
            "- clarity_score: structured, easy to follow, minimal fluff\n"
            "- star_score: clear Situation, Task, Action, and measurable Result\n"
            "- confidence_score: active voice, ownership ('I built/resolved'), decisive phrasing\n"
            "- overall_score: holistic interview readiness for this round\n"
            "Provide 2-3 specific strengths, 2-3 concrete improvements, and a sharper 60-second rewrite."
        )
        user_prompt = (
            f"Target Role: {target_role}\nRound Type: {round_type}\n"
            f"Question: {question}\nCandidate Answer:\n{answer_text}"
        )
        try:
            res = self.call_structured_llm(system_prompt, user_prompt, InterviewEvaluationOut, temperature=0.3)
            return res.model_dump()
        except Exception:
            words = answer_text.split()
            wc = len(words)
            has_metrics = any(ch.isdigit() for ch in answer_text)
            has_action = any(v in answer_text.lower() for v in ("built", "designed", "implemented", "fixed", "led", "improved", "tested"))
            clarity = min(92, max(42, 45 + min(wc, 80) // 2))
            star = min(90, 48 + (18 if has_action else 0) + (16 if has_metrics else 0))
            confidence = min(90, 50 + (15 if " i " in f" {answer_text.lower()} " else 0) + (12 if wc >= 35 else 0))
            overall = round((clarity + star + confidence) / 3)
            return {
                "clarity_score": clarity,
                "star_score": star,
                "confidence_score": confidence,
                "overall_score": overall,
                "strengths": [
                    "Addressed the core prompt directly." if wc >= 25 else "Kept the response brief.",
                    "Included concrete action verbs." if has_action else "Provided relevant context.",
                ],
                "improvements": [
                    "Add a measurable outcome (e.g., latency %, time saved, or user count)." if not has_metrics else "Tighten the opening sentence to state the Situation in under 10 seconds.",
                    "Explicitly separate what YOU did from what the team did using 'I' statements.",
                ],
                "sharper_version": (
                    f"In my recent {target_role} project, we faced a key bottleneck. "
                    "I took ownership of diagnosing the root cause, implemented a targeted fix, "
                    "and verified the improvement with measurable results."
                ),
            }
