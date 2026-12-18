import json
from typing import Any, Dict, List, Literal

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


class QuickCheckQuestion(BaseModel):
    question: str
    options: List[str] = Field(min_length=4, max_length=4)
    correct_option: Literal["A", "B", "C", "D"]
    explanation: str


class DoubtSolverOutput(BaseModel):
    answer_markdown: str
    key_takeaway: str
    topic_tag: str
    quick_check: QuickCheckQuestion
    follow_up_prompts: List[str] = Field(min_length=2, max_length=3)


class DoubtSolverAgent(BaseAgent):
    """Syllabus-grounded interactive AI mentor answering student doubts with RAG citations and self-check questions."""

    agent_type = "doubt_solver_agent"
    model_tier = "fast"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        question: str = (input_data.get("question") or "").strip()
        style: str = (input_data.get("explanation_style") or "Simple Intuition").strip()
        domain: str = (input_data.get("domain") or "Computer Science").strip()
        lesson_title: str = (input_data.get("lesson_title") or "").strip()
        syllabus_snippet: str = (input_data.get("syllabus_snippet") or "").strip()
        rag_chunks: List[Dict[str, Any]] = input_data.get("rag_chunks") or []
        exam_context: str = (input_data.get("exam_context") or "").strip()
        history: List[Dict[str, str]] = (input_data.get("history") or [])[-4:]  # sliding window saves tokens

        style_guidance = {
            "Simple Intuition": "Use crystal-clear everyday analogies, step-by-step intuition, and concise bullets.",
            "University Exam Ready": "Structure cleanly with Formal Definition, Core Steps/Architecture, Diagram/Formula Outline, and 5M/10M Exam Key Points.",
            "Code Walkthrough": "Show a short, clean runnable code example with line-by-line intuition and common bug warnings.",
            "Quick Check": "Give a tight conceptual summary and focus strongly on testing edge-case understanding.",
        }.get(style, "Explain clearly with examples and common pitfalls.")

        rag_text = "\n".join(
            f"- [{c.get('source_title')} | {c.get('unit_title')}]: {c.get('excerpt', '')[:450]}"
            for c in rag_chunks[:3]
        )

        system_prompt = (
            "You are NEXORA's Contextual AI Study Mentor. "
            "Resolve the student's doubt accurately, grounded in their retrieved university syllabus chunks and curated documentation. "
            f"Selected Explanation Style: {style} — {style_guidance}\n"
            "Also generate ONE crisp 4-option diagnostic quick_check question so the student can verify they understood your explanation."
        )
        user_prompt = (
            f"Domain / Subject: {domain}\n"
            f"Current Lesson / Topic: {lesson_title or 'General Concept'}\n"
            f"Retrieved Knowledge Context (RAG):\n{rag_text or syllabus_snippet[:1000] or '(General engineering domain context)'}\n"
            f"{f'Missed Exam Question Context:{chr(10)}{exam_context[:800]}' if exam_context else ''}\n"
            f"Recent Conversation (Last 4 Turns):\n{json.dumps(history, indent=1)}\n\n"
            f"Student Doubt: {question}\n\n"
            "Provide answer_markdown, key_takeaway, concise topic_tag, quick_check (4 options without A/B/C/D prefix in options text, correct_option as A/B/C/D), and 2 follow_up_prompts."
        )

        result = self.invoke_structured_llm(system_prompt, user_prompt, DoubtSolverOutput, temperature=0.3, max_tokens=1800)
        citations = [
            {"title": c.get("source_title", ""), "url": c.get("source_url", ""), "unit_title": c.get("unit_title", "")}
            for c in rag_chunks[:3]
            if c.get("source_title")
        ]
        return {**result.model_dump(), "citations": citations}
