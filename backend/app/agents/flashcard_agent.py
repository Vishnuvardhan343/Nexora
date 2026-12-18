import json
from typing import Any, Dict, List

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


class FlashcardItem(BaseModel):
    front: str
    back: str
    hint: str = ""
    key_formula_or_code: str = ""
    tag: str = "Core Concept"


class FlashcardDeckOutput(BaseModel):
    cards: List[FlashcardItem] = Field(min_length=4, max_length=10)


class FlashcardAgent(BaseAgent):
    """Generates active-recall flashcards cached once per syllabus unit/topic for whole cohorts."""

    agent_type = "flashcard_agent"
    model_tier = "fast"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        unit_title: str = (input_data.get("unit_title") or "Core Concepts").strip()
        domain: str = (input_data.get("domain") or "Computer Science").strip()
        topics: List[str] = input_data.get("topics", [])
        count: int = max(4, min(10, int(input_data.get("count") or 6)))

        system_prompt = (
            "You are NEXORA's Active Recall Flashcard Agent. "
            "Create crisp, memory-sticking study flashcards that test intuition, trade-offs, formulas/code, and interview edge cases—never vague fluff."
        )
        user_prompt = (
            f"Domain: {domain}\n"
            f"Unit / Phase Title: {unit_title}\n"
            f"Topics: {json.dumps(topics[:15])}\n\n"
            f"Generate {count} high-impact flashcards with front (question/prompt), back (concise explanation), hint, optional short key_formula_or_code, and tag."
        )

        out = self.invoke_structured_llm(system_prompt, user_prompt, FlashcardDeckOutput, temperature=0.3, max_tokens=2000)
        return {"cards": [c.model_dump() for c in out.cards[:count]]}
