import json
from typing import Any, Dict, List

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


class SessionAgendaModule(BaseModel):
    module_number: int
    duration: str
    topic: str
    hands_on_activity: str


class SessionPlanOutput(BaseModel):
    title: str
    request_type: str  # Conduct Student Session, Faculty Upskilling / FDP, Workshop / Bootcamp
    domain: str
    target_audience: str
    recommended_duration: str
    agenda: List[SessionAgendaModule] = Field(min_length=2)
    required_resources: str
    expected_readiness_outcome: str
    justification: str


class SessionPlannerAgent(BaseAgent):
    """Drafts a complete Student Session, Bootcamp, or Faculty Training (FDP) plan for approval."""

    agent_type = "session_planner_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        topic_or_cluster: str = (input_data.get("topic") or "Modern AI Engineering").strip()
        domain: str = (input_data.get("domain") or "Artificial Intelligence").strip()
        request_type: str = (input_data.get("request_type") or "Conduct Student Session").strip()
        student_demand_count: int = int(input_data.get("student_demand_count") or 0)
        target_audience: str = (input_data.get("target_audience") or "Year 1 & Year 2 Students").strip()
        faculty_note: str = (input_data.get("faculty_note") or "").strip()

        system_prompt = (
            "You are NEXORA's Faculty Session & Training Planner Agent. "
            "Given a student demand topic (or a faculty upskilling request), draft an actionable, structured "
            "workshop/session/FDP proposal including a hands-on agenda, lab/resource needs, expected student readiness gain, "
            "and a persuasive justification for HOD and University Management approval."
        )
        user_prompt = (
            f"Request Type: {request_type}\n"
            f"Domain: {domain}\n"
            f"Topic / Demand Cluster: {topic_or_cluster}\n"
            f"Student Demand Count: {student_demand_count}\n"
            f"Target Audience: {target_audience}\n"
            f"Faculty Context / Note: {faculty_note or 'Address syllabus gaps and majority student interest'}\n\n"
            "Generate a complete, ready-to-submit session/training plan."
        )

        result = self.invoke_structured_llm(system_prompt, user_prompt, SessionPlanOutput)
        return result.model_dump()
