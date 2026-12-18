from sqlalchemy.orm import Session

from app.models.admin_models import AgentConfig, FeatureFlag, SystemSetting


def seed_admin_data(db: Session) -> None:
    """Seed neutral SystemSettings, FeatureFlags, and AgentConfigs (zero fake users/errors)."""
    if db.query(SystemSetting).first() is None:
        settings_seed = [
            ("platform_name", "NEXORA Academic-Industry AI Platform", "general"),
            ("support_email", "support@nexora-campus.edu", "general"),
            ("default_academic_year", "2026-2027", "general"),
            ("default_semester", "1", "general"),
            ("llm_provider", "Groq + OpenRouter Multi-Agent Pool", "ai"),
            ("llm_model_name", "openai/gpt-oss-120b / openai/gpt-oss-20b / gpt-4o-mini", "ai"),
            ("enable_llm_explanations", "true", "ai"),
            ("daily_doubt_limit", "35", "ai"),
            ("daily_path_gen_limit", "6", "ai"),
            ("daily_resource_swap_limit", "15", "ai"),
            ("daily_exam_gen_limit", "8", "ai"),
            ("daily_flashcard_gen_limit", "12", "ai"),
            ("daily_course_build_limit", "5", "ai"),
            ("daily_resume_assist_limit", "15", "ai"),
            ("daily_interview_limit", "12", "ai"),
            ("password_min_length", "8", "security"),
            ("session_expiry_minutes", "1440", "security"),
            ("max_login_attempts", "5", "security"),
        ]
        for key, val, stype in settings_seed:
            db.add(SystemSetting(setting_key=key, setting_value=val, setting_type=stype))

    if db.query(FeatureFlag).first() is None:
        flags_seed = [
            ("enable_student_learning_freedom", True, "Allow students unrestricted domain & learning path generation"),
            ("enable_student_course_agent", True, "Enable AI Course Recommendation Agent for students"),
            ("enable_certifications", True, "Enable Free & Paid Certifications discovery"),
            ("enable_dynamic_exams", True, "Enable Dynamic AI Custom Exam Generator"),
            ("enable_resume_builder", True, "Enable ATS Resume Builder & PDF export"),
            ("enable_job_recommendations", True, "Enable Genuine Jobs & Internships Matching Agent"),
            ("enable_faculty_gap_analysis", True, "Enable Faculty Curriculum Gap Analysis"),
            ("enable_faculty_training_approvals", True, "Enable Faculty Training & Student Session approval workflow"),
        ]
        for fkey, fval, desc in flags_seed:
            db.add(FeatureFlag(flag_key=fkey, flag_value=fval, description=desc))

    agents_seed = [
        ("course_agent", "Course Recommendation Agent", "Student AI", "Ranks syllabus & external courses to fill curriculum gaps."),
        ("certification_agent", "Certification Advisor Agent", "Student AI", "Matches certifications to missing & updated industry skills."),
        ("skill_analysis_agent", "Skill Analysis Agent", "Student AI", "Evaluates mock exams and diagnoses strengths/weaknesses."),
        ("resume_agent", "ATS Resume Evaluator Agent", "Student AI", "Scores resumes semantically against target roles."),
        ("job_agent", "Genuine Job & Internship Agent", "Student AI", "Screens and ranks genuine jobs and internships."),
        ("learning_path_agent", "Learning Path & Bridge Agent", "Student AI", "Bridges 1st-year to 2nd-year+ syllabus & industry gaps."),
        ("course_builder_agent", "AI Bridge Course Authoring Agent", "Student & Faculty AI", "Builds lazy-cached interactive courses & exam sheets grounded in RAG."),
        ("resource_curator_agent", "Resource Curator & Swapper Agent", "Student AI", "Curates and refines learning resources to student style."),
        ("doubt_solver_agent", "Contextual AI Doubt Solver", "Student AI", "Resolves syllabus, lesson & exam doubts with check quizzes."),
        ("flashcard_agent", "Active Recall Flashcard Agent", "Student AI", "Generates reusable flip-card decks cached per syllabus unit."),
        ("dynamic_exam_agent", "Dynamic Exam & Blueprint Agent", "Student AI", "Generates non-repeating, same-pattern interactive assessments."),
        ("interview_coach_agent", "Campus Interview Coach Agent", "Student AI", "Generates mock interview questions & evaluates STAR responses."),
        ("semester_syllabus_bundle_agent", "Semester Syllabus Bundle Agent", "Faculty AI", "Parses multi-subject semester booklets via Multimodal Vision OCR."),
        ("student_interest_report_agent", "Student Interest Report Agent", "Faculty & Management AI", "Clusters majority student interests for session planning."),
        ("session_planner_agent", "Session & Training Planner Agent", "Faculty AI", "Drafts student workshops & FDP proposals for approval."),
        ("training_approval_agent", "Training Approval Brief Agent", "Management AI", "Summarizes training/session requests for HOD/University."),
        ("document_processing_agent", "Syllabus Document Agent", "Faculty AI", "Extracts structured units, outcomes & labs from syllabi."),
        ("curriculum_gap_agent", "Curriculum Gap Agent", "Faculty AI", "Identifies gaps between syllabus and industry requirements."),
        ("recommendation_agent", "Curriculum Advisory Agent", "Faculty AI", "Creates advisory course improvement notes for faculty."),
        ("impact_simulation_agent", "Impact Simulation Agent", "Faculty AI", "Simulates coverage & readiness impact of syllabus updates."),
        ("faculty_insight_agent", "Faculty Cohort Insight Agent", "Faculty AI", "Analyzes cohort readiness and weak skills."),
        ("industry_trend_agent", "Industry Trend Agent", "Faculty AI", "Tracks emerging skills against department coverage."),
        ("university_insight_agent", "University Insight Agent", "Management AI", "Synthesizes cross-department readiness & coverage."),
        ("accreditation_report_agent", "Institutional Report Agent", "Management AI", "Compiles institutional alignment & readiness reports."),
        ("trend_alignment_agent", "Trend Alignment Agent", "Management AI", "Maps industry trends across departments."),
        ("admin_insight_agent", "Admin Insight Agent", "Platform AI", "Monitors platform health and operational alerts."),
        ("data_quality_agent", "Data Quality Agent", "Platform AI", "Audits catalog records for missing/invalid fields."),
        ("import_mapping_agent", "Import Mapping Agent", "Platform AI", "Validates and maps CSV import headers."),
        ("audit_summary_agent", "Audit Summary Agent", "Platform AI", "Summarizes sanitized security & governance audit logs."),
    ]
    for aname, dname, cat, desc in agents_seed:
        if not db.query(AgentConfig).filter(AgentConfig.agent_name == aname).first():
            db.add(AgentConfig(agent_name=aname, display_name=dname, category=cat, is_enabled=True, description=desc))

    db.commit()
