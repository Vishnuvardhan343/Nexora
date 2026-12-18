import json
from typing import Any, Dict, List

from pydantic import BaseModel

from app.agents.base import BaseAgent


class UniversityInsightOutput(BaseModel):
    flagged_departments: List[str]
    insights: List[str]


class UniversityInsightAgent(BaseAgent):
    """LLM-powered agent summarizing institution-wide KPIs and department readiness."""

    agent_type = "university_insight_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        dept_summaries: List[Dict[str, Any]] = input_data.get("departments", [])
        if not dept_summaries:
            return {
                "average_coverage": 0.0,
                "average_readiness": 0.0,
                "flagged_departments": [],
                "insights": ["No department performance summaries available yet."],
            }

        avg_cov = round(sum(d["average_curriculum_coverage"] for d in dept_summaries) / len(dept_summaries), 1)
        avg_ready = round(sum(d["average_student_readiness"] for d in dept_summaries) / len(dept_summaries), 1)

        system_prompt = (
            "You are NEXORA's University Executive Insight Agent. "
            "Review department curriculum coverage, student readiness, and gap counts. "
            "Identify flagged_departments needing attention (e.g., readiness < 70% or high gaps) "
            "and write 2-4 concise executive insights."
        )
        user_prompt = (
            f"Average Coverage: {avg_cov}%, Average Readiness: {avg_ready}%\n"
            f"Departments:\n{json.dumps(dept_summaries, indent=2)}\n\n"
            "Return flagged_departments and executive insights."
        )

        llm_out = self.invoke_structured_llm(system_prompt, user_prompt, UniversityInsightOutput)
        return {
            "average_coverage": avg_cov,
            "average_readiness": avg_ready,
            "flagged_departments": llm_out.flagged_departments,
            "insights": llm_out.insights,
        }


class TrainingApprovalSummaryOutput(BaseModel):
    decision_points: List[str]
    governance_note: str


class TrainingApprovalAgent(BaseAgent):
    """Summarizes Faculty Training & Student Session requests for HOD/University approval."""

    agent_type = "training_approval_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        req = input_data.get("training_request") or input_data.get("recommendation") or {}
        demand_count = input_data.get("student_demand_count", req.get("student_demand_count", 0))

        system_prompt = (
            "You are NEXORA's Training & Session Approval Brief Agent. "
            "Summarize a faculty request (for conducting a student workshop/session or attending a Faculty Development Program) "
            "for HOD and University Management review. Highlight student demand evidence, resource needs, and expected impact."
        )
        user_prompt = (
            f"Request Details:\n{json.dumps(req, indent=2)}\n"
            f"Supporting Student Demand Count: {demand_count}\n\n"
            "Return concise decision_points (3-4 bullets) and a governance_note."
        )

        llm_out = self.invoke_structured_llm(system_prompt, user_prompt, TrainingApprovalSummaryOutput)
        return llm_out.model_dump()


# Backward-compatible alias if referenced by older scripts
ApprovalSummaryAgent = TrainingApprovalAgent


class AccreditationReportOutput(BaseModel):
    summary: List[str]


class AccreditationReportAgent(BaseAgent):
    """LLM-powered agent compiling institutional alignment, student interest, and readiness reports."""

    agent_type = "accreditation_report_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        report_type = input_data.get("report_type", "Institutional Readiness & Alignment Report")
        departments = input_data.get("departments", [])
        interest_summary = input_data.get("student_interest_summary", "")

        system_prompt = (
            "You are NEXORA's Institutional Reporting Agent. "
            "Synthesize department curriculum coverage, student readiness scores, and student demand trends "
            "into 3-5 clear executive summary bullet points."
        )
        user_prompt = (
            f"Report Type: {report_type}\n"
            f"Departments:\n{json.dumps(departments, indent=2)}\n"
            f"Student Interest Context: {interest_summary or 'N/A'}\n\n"
            "Generate the executive summary bullets."
        )

        llm_out = self.invoke_structured_llm(system_prompt, user_prompt, AccreditationReportOutput)
        return {"report_type": report_type, "summary": llm_out.summary}


class TrendAlignmentItem(BaseModel):
    skill: str
    domain: str
    relevant_departments: List[str]
    coverage_status: str  # Covered, Gap Identified
    demand_level: str  # High, Emerging
    source_name: str
    source_url: str
    published_date: str
    evidence: str


class TrendAlignmentOutput(BaseModel):
    trends: List[TrendAlignmentItem]


class TrendAlignmentAgent(BaseAgent):
    """LLM-powered agent mapping industry trends across university departments."""

    agent_type = "trend_alignment_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        requirements = input_data.get("requirements", [])
        covered_skills = {str(s).strip().lower() for s in input_data.get("covered_skills", []) if str(s).strip()}

        if not requirements:
            return {"trends": [], "total": 0}

        domain_dept_map = {
            "artificial intelligence": ["CSE", "AI & DS"],
            "data science": ["CSE", "AI & DS", "IT"],
            "cloud computing": ["CSE", "IT"],
            "software engineering": ["CSE", "IT"],
            "cybersecurity": ["CSE", "IT"],
            "embedded": ["ECE", "EEE"],
            "electronics": ["ECE", "EEE"],
        }

        trends: List[Dict[str, Any]] = []
        seen_skills = set()
        for req in requirements:
            domain = str(req.get("domain") or "Software Engineering")
            depts = domain_dept_map.get(domain.lower(), ["CSE", "IT"])
            source_name = str(req.get("source_name") or "Industry Benchmark")
            source_url = str(req.get("source_url") or "")
            published_date = str(req.get("published_date") or "")
            evidence = str(req.get("evidence_text") or "")
            source_type = str(req.get("source_type") or "").lower()
            demand_level = "Emerging" if "report" in source_type or "emerging" in evidence.lower() else "High"

            for skill in req.get("required_skills", []):
                sk = str(skill).strip()
                if not sk or sk.lower() in seen_skills:
                    continue
                seen_skills.add(sk.lower())
                is_covered = any(
                    sk.lower() == c or sk.lower() in c or c in sk.lower()
                    for c in covered_skills
                )
                trends.append(
                    {
                        "skill": sk,
                        "domain": domain,
                        "relevant_departments": depts,
                        "coverage_status": "Covered" if is_covered else "Gap Identified",
                        "demand_level": demand_level,
                        "source_name": source_name,
                        "source_url": source_url,
                        "published_date": published_date,
                        "evidence": evidence,
                    }
                )

        return {"trends": trends, "total": len(trends)}
