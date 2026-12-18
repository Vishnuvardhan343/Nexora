import json
from typing import Any, Dict, List

from pydantic import BaseModel

from app.agents.base import BaseAgent

REQUIRED_IMPORT_COLUMNS = {
    "Users": ["full_name", "email", "college_id", "role"],
    "Courses": ["title", "provider", "domain", "level", "source_type"],
    "Certifications": ["title", "provider", "skill_area", "level", "price_type"],
    "Jobs": ["title", "company", "location", "employment_type", "required_skills_csv"],
    "Mock exam questions": ["exam_id", "question_text", "option_a", "option_b", "option_c", "option_d", "correct_option"],
}


class AdminInsightOutput(BaseModel):
    health_status: str  # Healthy, Attention Required
    alerts: List[str]
    summary: str


class AdminInsightAgent(BaseAgent):
    """LLM-powered platform health and operational diagnostic agent."""

    agent_type = "admin_insight_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        system_prompt = (
            "You are NEXORA's Platform Admin Insight Agent. "
            "Evaluate platform telemetry (failed agents, pending/failed imports, total provisioned users) "
            "and return health_status ('Healthy' or 'Attention Required'), concrete alerts, and a concise summary."
        )
        user_prompt = f"Platform Telemetry:\n{json.dumps(input_data, indent=2)}\n\nReturn structured operational insights."
        result = self.invoke_structured_llm(system_prompt, user_prompt, AdminInsightOutput)
        return result.model_dump()


class DataQualityOutput(BaseModel):
    issues: List[Dict[str, Any]]
    remediation_summary: str


class DataQualityAgent(BaseAgent):
    """Audits catalog records for missing/invalid fields and produces LLM remediation guidance."""

    agent_type = "data_quality_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        courses = input_data.get("courses", [])
        certs = input_data.get("certifications", [])
        jobs = input_data.get("jobs", [])
        exams = input_data.get("exams", [])

        issues: List[Dict[str, Any]] = []
        for c in courses:
            if not str(c.get("url", "")).startswith("http"):
                issues.append({"entity": "Course", "title": c.get("title"), "issue": "Invalid or missing URL"})
            if not c.get("skills_csv"):
                issues.append({"entity": "Course", "title": c.get("title"), "issue": "Missing skills tags"})
        for cert in certs:
            if not str(cert.get("url", "")).startswith("http"):
                issues.append({"entity": "Certification", "title": cert.get("title"), "issue": "Invalid or missing URL"})
        for job in jobs:
            if not job.get("salary_range"):
                issues.append({"entity": "Job", "title": job.get("title"), "issue": "Missing salary range"})
        for ex in exams:
            if ex.get("actual_questions", 0) != ex.get("total_questions", 0):
                issues.append(
                    {
                        "entity": "MockExam",
                        "title": ex.get("title"),
                        "issue": f"Question count mismatch (declared {ex.get('total_questions')}, actual {ex.get('actual_questions')})",
                    }
                )

        system_prompt = (
            "You are NEXORA's Catalog Data Quality Agent. "
            "Review detected catalog anomalies and write a concise remediation_summary for the platform admin."
        )
        user_prompt = (
            f"Catalog Counts: courses={len(courses)}, certs={len(certs)}, jobs={len(jobs)}, exams={len(exams)}\n"
            f"Detected Structural Issues ({len(issues)}):\n{json.dumps(issues[:25], indent=2)}\n\n"
            "Return the issues list (preserving detected issues) and remediation_summary."
        )
        llm_out = self.invoke_structured_llm(system_prompt, user_prompt, DataQualityOutput)
        final_issues = issues if issues else llm_out.issues
        return {"issues": final_issues, "total_issues": len(final_issues), "remediation_summary": llm_out.remediation_summary}


class ImportMappingLLMOutput(BaseModel):
    suggested_mapping: Dict[str, str]
    notes: str


class ImportMappingAgent(BaseAgent):
    """LLM-assisted CSV column mapper paired with strict row validation."""

    agent_type = "import_mapping_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        import_type = input_data.get("import_type", "Users")
        headers: List[str] = [h.strip() for h in input_data.get("headers", [])]
        rows: List[Dict[str, Any]] = input_data.get("rows", [])
        required = REQUIRED_IMPORT_COLUMNS.get(import_type, [])

        system_prompt = (
            "You are NEXORA's CSV Import Mapping Agent. "
            "Map the provided CSV headers to the exact required target schema columns. "
            "Only map a required column if a matching or semantically equivalent header exists."
        )
        user_prompt = (
            f"Import Type: {import_type}\n"
            f"Required Columns: {json.dumps(required)}\n"
            f"Uploaded CSV Headers: {json.dumps(headers)}\n\n"
            "Return suggested_mapping {required_col: uploaded_header} and brief mapping notes."
        )
        llm_out = self.invoke_structured_llm(system_prompt, user_prompt, ImportMappingLLMOutput)

        lower_headers = {h.lower(): h for h in headers}
        suggested_mapping: Dict[str, str] = {}
        missing_columns: List[str] = []

        for req in required:
            llm_candidate = llm_out.suggested_mapping.get(req)
            if llm_candidate and llm_candidate in headers:
                suggested_mapping[req] = llm_candidate
            elif req.lower() in lower_headers:
                suggested_mapping[req] = lower_headers[req.lower()]
            else:
                missing_columns.append(req)

        row_errors: List[Dict[str, Any]] = []
        for idx, row in enumerate(rows, start=1):
            for req in required:
                mapped_col = suggested_mapping.get(req, req)
                val = str(row.get(mapped_col, "")).strip()
                if not val:
                    row_errors.append({"row": idx, "error": f"Missing required field '{req}'"})
            if import_type == "Users":
                email_val = str(row.get(suggested_mapping.get("email", "email"), "")).strip()
                if email_val and "@" not in email_val:
                    row_errors.append({"row": idx, "error": f"Invalid email format '{email_val}'"})
                role_val = str(row.get(suggested_mapping.get("role", "role"), "")).strip().lower()
                if role_val and role_val not in {"student", "faculty", "hod", "university", "admin"}:
                    row_errors.append({"row": idx, "error": f"Invalid role '{role_val}'"})

        return {
            "import_type": import_type,
            "required_columns": required,
            "suggested_mapping": suggested_mapping,
            "missing_columns": missing_columns,
            "row_errors": row_errors,
            "is_valid": len(missing_columns) == 0 and len(row_errors) == 0,
            "notes": llm_out.notes,
        }


class AuditActionCount(BaseModel):
    action: str
    count: int


class AuditSummaryOutput(BaseModel):
    top_actions: List[AuditActionCount]
    summary: str


class AuditSummaryAgent(BaseAgent):
    """LLM-powered agent summarizing sanitized administrative audit trails."""

    agent_type = "audit_summary_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        logs: List[Dict[str, Any]] = input_data.get("logs", [])
        if not logs:
            return {
                "total_reviewed": 0,
                "top_actions": [],
                "summary": "No audit logs recorded yet.",
            }

        system_prompt = (
            "You are NEXORA's Security & Governance Audit Agent. "
            "Analyze the sanitized audit trail, count the top actions, and produce a concise executive summary "
            "noting any unusual privilege changes or confirming normal operation."
        )
        user_prompt = f"Sanitized Audit Logs ({len(logs)} entries):\n{json.dumps(logs[:50], indent=2)}"
        llm_out = self.invoke_structured_llm(system_prompt, user_prompt, AuditSummaryOutput)
        return {
            "total_reviewed": len(logs),
            "top_actions": [a.model_dump() for a in llm_out.top_actions],
            "summary": llm_out.summary,
        }
