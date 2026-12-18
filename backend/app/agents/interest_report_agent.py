import json
from typing import Any, Dict, List

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent


class InterestCluster(BaseModel):
    topic_cluster: str
    domain: str
    student_count: int
    demand_level: str  # Majority, High, Growing
    semesters_interested: List[int]
    syllabus_coverage_status: str  # Not in Current Syllabus, Partially Covered, Ahead of Syllabus (Year 2+)
    avg_readiness_score: float
    recommended_action: str


class StudentInterestReportOutput(BaseModel):
    executive_summary: str
    majority_clusters: List[InterestCluster]
    cross_year_bridge_insight: str
    faculty_action_items: List[str] = Field(min_length=1)


class StudentInterestReportAgent(BaseAgent):
    """Clusters student learning wishes and custom exam requests to guide faculty session planning."""

    agent_type = "student_interest_report_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        interest_logs: List[Dict[str, Any]] = input_data.get("interest_logs", [])
        syllabus_topics: List[str] = input_data.get("syllabus_topics", [])
        avg_exam_scores_by_domain: Dict[str, float] = input_data.get("avg_exam_scores_by_domain", {})
        department_name: str = (input_data.get("department") or "Institution").strip()

        if not interest_logs:
            return {
                "executive_summary": f"No student learning wishes or custom exam requests logged yet for {department_name}.",
                "majority_clusters": [],
                "cross_year_bridge_insight": "Once students generate learning paths or custom AI exams, cross-year demand trends will appear here.",
                "faculty_action_items": [
                    "Encourage students to set their target role and generate personalized learning paths.",
                    "Upload faculty course syllabi across all semesters so gaps and 2nd-year+ bridges can be detected.",
                ],
                "total_signals": 0,
            }

        system_prompt = (
            "You are NEXORA's Student Interest & Demand Analytics Agent. "
            "Analyze raw student learning-path wishes, custom exam requests, and target roles. "
            "Group similar wishes into clean `majority_clusters`, identify topics where a majority or large group of students want the same thing, "
            "highlight where 1st-year students are requesting 2nd-year+ or out-of-syllabus industry skills, "
            "and produce an executive report so Faculty/HOD/University can plan workshops, bootcamps, or training sessions."
        )
        user_prompt = (
            f"Department/Scope: {department_name}\n"
            f"Total Interest Signals: {len(interest_logs)}\n"
            f"Current Faculty Syllabus Topics: {json.dumps(syllabus_topics[:30])}\n"
            f"Average Student Exam Readiness by Domain: {json.dumps(avg_exam_scores_by_domain)}\n\n"
            f"Student Interest Logs:\n{json.dumps(interest_logs[:60], indent=2)}\n\n"
            "Cluster these interests and generate the structured faculty/management demand report."
        )

        result = self.invoke_structured_llm(system_prompt, user_prompt, StudentInterestReportOutput)
        out = result.model_dump()
        out["total_signals"] = len(interest_logs)
        return out
