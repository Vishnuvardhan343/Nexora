import json
import random
from typing import Any, Dict, List, Literal

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


class MatchPair(BaseModel):
    left: str
    right: str


class GeneratedQuestion(BaseModel):
    section_name: str = "Core Assessment"
    question_format: Literal["mcq", "code_trace", "ordering", "matching"] = "mcq"
    marks: int = 1
    question_text: str
    code_snippet: str = ""
    option_a: str = ""
    option_b: str = ""
    option_c: str = ""
    option_d: str = ""
    correct_option: Literal["A", "B", "C", "D"] = "A"
    ordered_steps: List[str] = Field(default_factory=list)
    match_pairs: List[MatchPair] = Field(default_factory=list)
    skill_tag: str
    difficulty: Literal["Beginner", "Intermediate", "Advanced"] = "Intermediate"
    hints: List[str] = Field(default_factory=list)
    explanation: str


class DynamicExamOutput(BaseModel):
    exam_title: str
    questions: List[GeneratedQuestion] = Field(min_length=1)


def _normalize_generated_question(raw_q: GeneratedQuestion) -> Dict[str, Any]:
    """Ensure every interactive format (mcq, code_trace, ordering, matching) has valid answer payloads & 2 hints."""
    d = raw_q.model_dump()
    fmt = d.get("question_format") or "mcq"

    if fmt in {"mcq", "code_trace"}:
        # Ensure non-empty options
        for opt_k, fallback in [("option_a", "Option A"), ("option_b", "Option B"), ("option_c", "Option C"), ("option_d", "Option D")]:
            if not (d.get(opt_k) or "").strip():
                d[opt_k] = fallback
        d["correct_answer"] = d.get("correct_option") or "A"
        d["payload"] = {
            "question_format": fmt,
            "code_snippet": d.get("code_snippet") or "",
            "option_a": d["option_a"],
            "option_b": d["option_b"],
            "option_c": d["option_c"],
            "option_d": d["option_d"],
            "marks": d.get("marks") or 1,
            "section_name": d.get("section_name") or "Core Assessment",
        }
    elif fmt == "ordering":
        steps = [s.strip() for s in (d.get("ordered_steps") or []) if s and s.strip()]
        if len(steps) < 3:
            steps = [
                d.get("option_a") or "Initialize & Parse Input",
                d.get("option_b") or "Validate & Transform State",
                d.get("option_c") or "Execute Core Algorithm",
                d.get("option_d") or "Return Verified Output",
            ]
        scrambled = list(steps)
        if len(scrambled) > 1:
            random.shuffle(scrambled)
            if scrambled == steps:
                scrambled = scrambled[1:] + scrambled[:1]
        d["correct_answer"] = json.dumps(steps)
        d["option_a"] = steps[0]
        d["option_b"] = steps[1] if len(steps) > 1 else ""
        d["option_c"] = steps[2] if len(steps) > 2 else ""
        d["option_d"] = steps[3] if len(steps) > 3 else ""
        d["correct_option"] = "A"
        d["payload"] = {
            "question_format": "ordering",
            "scrambled_steps": scrambled,
            "correct_steps": steps,
            "marks": d.get("marks") or 2,
            "section_name": d.get("section_name") or "Sequencing Section",
        }
    else:  # matching
        pairs = d.get("match_pairs") or []
        if len(pairs) < 2:
            pairs = [
                {"left": d.get("option_a") or "Concept A", "right": "Primary Application"},
                {"left": d.get("option_b") or "Concept B", "right": "Optimal Use Case"},
                {"left": d.get("option_c") or "Concept C", "right": "Complexity / Constraint"},
            ]
        lefts = [p["left"] for p in pairs]
        rights = [p["right"] for p in pairs]
        scrambled_rights = list(rights)
        if len(scrambled_rights) > 1:
            random.shuffle(scrambled_rights)
        answer_map = {p["left"]: p["right"] for p in pairs}
        d["correct_answer"] = json.dumps(answer_map)
        d["option_a"] = lefts[0]
        d["option_b"] = lefts[1] if len(lefts) > 1 else ""
        d["option_c"] = lefts[2] if len(lefts) > 2 else ""
        d["option_d"] = lefts[3] if len(lefts) > 3 else ""
        d["correct_option"] = "A"
        d["payload"] = {
            "question_format": "matching",
            "left_items": lefts,
            "right_options": scrambled_rights,
            "correct_pairs": answer_map,
            "marks": d.get("marks") or 2,
            "section_name": d.get("section_name") or "Concept Mapping",
        }

    hints = [h.strip() for h in (d.get("hints") or []) if h and h.strip()]
    if len(hints) == 0:
        hints = [
            f"Focus on the core principles of {d.get('skill_tag', 'this topic')}.",
            d.get("explanation", "")[:140] or "Eliminate choices that violate foundational constraints.",
        ]
    elif len(hints) == 1:
        hints.append(d.get("explanation", "")[:140] or "Think step by step through edge cases.")
    d["hints"] = hints[:2]
    return d


class DynamicExamAgent(BaseAgent):
    """Generates fresh, non-repeating interactive assessments (ad-hoc OR blueprint-pattern locked)."""

    agent_type = "dynamic_exam_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        domain: str = (input_data.get("domain") or "Artificial Intelligence").strip()
        topic_wish: str = (input_data.get("topic_wish") or "").strip()
        difficulty: str = (input_data.get("difficulty") or "Intermediate").strip()
        num_questions: int = max(3, min(15, int(input_data.get("num_questions") or 5)))
        student_semester: int = int(input_data.get("semester") or 1)
        syllabus_topics: List[str] = input_data.get("syllabus_topics", [])
        target_role: str = (input_data.get("target_role") or "Software Engineer").strip()
        pattern_spec: List[Dict[str, Any]] = input_data.get("pattern_spec") or []
        seen_stems: List[str] = input_data.get("seen_question_stems") or []
        weak_skills: List[str] = input_data.get("weak_skills") or []

        if pattern_spec:
            total_needed = sum(int(sec.get("question_count") or 1) for sec in pattern_spec)
            pattern_instructions = (
                f"STRICT BLUEPRINT PATTERN ({total_needed} total questions — keep exact section_name, question_format, difficulty, and marks):\n"
                f"{json.dumps(pattern_spec, indent=1)}\n"
                "Formatting rules by `question_format`:\n"
                "- `mcq`: 4 clear options (option_a..option_d) + correct_option (A/B/C/D).\n"
                "- `code_trace`: include short runnable/buggy `code_snippet` (4-12 lines) + 4 options (option_a..option_d) + correct_option.\n"
                "- `ordering`: populate `ordered_steps` with 4-5 sequential strings in the TRUE logical order.\n"
                "- `matching`: populate `match_pairs` with 3-4 `{left, right}` items.\n"
            )
            expected_count = total_needed
        else:
            pattern_instructions = (
                f"Generate exactly {num_questions} varied questions mixing practical `mcq` and `code_trace` (include at least 1 `code_trace` if domain involves code/SQL) "
                "and 2 progressive `hints` per question."
            )
            expected_count = num_questions

        system_prompt = (
            "You are NEXORA's Dynamic & Blueprint Exam Generator Agent. "
            "Create completely fresh, practical, non-repeating questions testing deep comprehension rather than rote trivia. "
            "CRITICAL ANTI-REPEAT RULE: NEVER repeat, paraphrase, or reuse scenarios from `Previously Seen Questions`."
        )
        user_prompt = (
            f"Domain: {domain}\n"
            f"Student Focus / Wish: {topic_wish or 'Comprehensive domain & syllabus bridge mastery'}\n"
            f"Default Difficulty: {difficulty}\n"
            f"Student Semester: {student_semester} (Target Role: {target_role})\n"
            f"Related College Syllabus Topics: {json.dumps(syllabus_topics[:15])}\n"
            f"Weak Skills to Reinforce (bias ~40% of slots here if non-empty): {json.dumps(weak_skills[:8])}\n"
            f"Previously Seen Questions (DO NOT REPEAT): {json.dumps(seen_stems[:20])}\n\n"
            f"{pattern_instructions}\n"
            "ALWAYS include 2 progressive `hints` (`hints`: [nudge1, closer_clue2]), concise `skill_tag`, and clear `explanation` for every question."
        )

        result = self.invoke_structured_llm(
            system_prompt,
            user_prompt,
            DynamicExamOutput,
            temperature=0.65,
            max_tokens=4500,
        )

        normalized = [_normalize_generated_question(q) for q in result.questions[:expected_count]]
        return {
            "exam_title": result.exam_title,
            "domain": domain,
            "difficulty": difficulty,
            "questions": normalized,
        }
