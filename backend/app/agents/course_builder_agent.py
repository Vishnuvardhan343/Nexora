import json
from typing import Any, Dict, List, Literal

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


class ModuleOutlineOut(BaseModel):
    title: str
    syllabus_gap_addressed: str
    estimated_minutes: int = 40
    learning_objectives: List[str] = Field(min_length=2, max_length=4)
    lesson_titles: List[str] = Field(min_length=2, max_length=4)


class CourseOutlineOutput(BaseModel):
    course_title: str
    course_description: str
    level: Literal["Beginner", "Intermediate", "Advanced"] = "Intermediate"
    skills: List[str] = Field(min_length=3, max_length=8)
    modules: List[ModuleOutlineOut] = Field(min_length=2, max_length=5)


class PracticeCheckOut(BaseModel):
    question: str
    options: List[str] = Field(min_length=4, max_length=4)
    correct_option: Literal["A", "B", "C", "D"]
    explanation: str


class LessonContentOutput(BaseModel):
    study_markdown: str
    code_example: str = ""
    exam_sheet_markdown: str
    key_takeaways: List[str] = Field(min_length=2, max_length=5)
    mini_exercise: str
    practice_check: PracticeCheckOut


class CourseOutlineAgent(BaseAgent):
    """Generates modular bridge-course outlines grounded in syllabus gaps & RAG chunks."""

    agent_type = "course_builder_agent"
    model_tier = "heavy"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        topic_wish: str = (input_data.get("topic_wish") or "").strip()
        domain: str = (input_data.get("domain") or "Artificial Intelligence").strip()
        level: str = (input_data.get("level") or "Intermediate").strip()
        learning_style: str = (input_data.get("learning_style") or "Hands-on").strip()
        num_modules: int = max(2, min(5, int(input_data.get("num_modules") or 4)))
        department_name: str = (input_data.get("department_name") or "Engineering").strip()
        rag_chunks: List[Dict[str, Any]] = input_data.get("rag_chunks", [])
        syllabus_gaps: List[str] = input_data.get("syllabus_gaps", [])

        system_prompt = (
            "You are NEXORA's AI Course Architect Agent. "
            "Design a crisp, high-signal bridge course outline tailored to university students so they master both their syllabus foundation and modern industry skills. "
            "Break the course into focused modules with concrete lesson titles."
        )
        user_prompt = (
            f"Department: {department_name}\n"
            f"Domain: {domain}, Target Level: {level}, Style: {learning_style}, Modules Needed: {num_modules}\n"
            f"Course Goal / Gap Topic: {topic_wish}\n"
            f"Detected Skill Gaps: {json.dumps(syllabus_gaps[:10])}\n\n"
            f"Grounded Syllabus & Curated Docs Context (RAG):\n{json.dumps(rag_chunks[:4], indent=1)}\n\n"
            "Return course_title, course_description, skills, and structured modules (with 2-3 clear lesson_titles per module)."
        )

        out = self.invoke_structured_llm(system_prompt, user_prompt, CourseOutlineOutput, temperature=0.3, max_tokens=2600)
        return out.model_dump()


class LessonContentAgent(BaseAgent):
    """Lazily generates 2 clean cached views per lesson (Study & Code Lab + 5M/10M Exam Revision Sheet) grounded in RAG."""

    agent_type = "course_builder_agent"
    model_tier = "fast"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        course_title: str = (input_data.get("course_title") or "Bridge Course").strip()
        module_title: str = (input_data.get("module_title") or "Module").strip()
        lesson_title: str = (input_data.get("lesson_title") or "Lesson").strip()
        domain: str = (input_data.get("domain") or "Computer Science").strip()
        learning_style: str = (input_data.get("learning_style") or "Hands-on").strip()
        rag_chunks: List[Dict[str, Any]] = input_data.get("rag_chunks", [])

        rag_text = "\n".join(
            f"- [{c.get('source_title')} | {c.get('unit_title')}]: {str(c.get('excerpt', ''))[:320]}"
            for c in rag_chunks[:3]
        )

        system_prompt = (
            "You are NEXORA's Interactive Lesson Authoring Agent. "
            "Produce TWO structured, concise study views for this exact lesson:\n"
            "1. `study_markdown`: Engaging, practical explanation tailored to the student's style (intuition, industry context, common pitfalls) + `code_example` (crisp runnable snippet or formula).\n"
            "2. `exam_sheet_markdown`: Concise 5M/10M University Exam Revision Sheet (Formal Definition, Step-by-Step Mechanism, Markdown Comparison Table, High-Scoring Keywords).\n"
            "Ground accuracy strictly in the retrieved RAG Syllabus & Documentation context when applicable."
        )
        user_prompt = (
            f"Course: {course_title} ({domain})\n"
            f"Module: {module_title}\n"
            f"Lesson Title: {lesson_title}\n"
            f"Preferred Style: {learning_style}\n\n"
            f"Retrieved Knowledge Context (RAG):\n{rag_text or '(Use core domain fundamentals)'}\n\n"
            "Return study_markdown (crisp markdown), code_example, exam_sheet_markdown (crisp markdown), key_takeaways (3-5 bullets), mini_exercise, and 1 4-option practice_check."
        )

        out = self.invoke_structured_llm(system_prompt, user_prompt, LessonContentOutput, temperature=0.25, max_tokens=4200)
        citations = [
            {
                "title": c.get("source_title", ""),
                "url": c.get("source_url", ""),
                "unit_title": c.get("unit_title", ""),
            }
            for c in rag_chunks
            if c.get("source_title")
        ]
        return {**out.model_dump(), "citations": citations}
