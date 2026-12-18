from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, text
from sqlalchemy.orm import relationship

from app.database import Base
from app.models.models import utcnow


class AdminProfile(Base):
    __tablename__ = "admin_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    phone = Column(String(30), default="")
    bio = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User")


class Institution(Base):
    __tablename__ = "institutions"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False, unique=True)
    code = Column(String(30), nullable=False, unique=True)
    location = Column(String(160), nullable=False, default="")
    status = Column(String(30), nullable=False, default="Active")  # Active, Inactive, Archived
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class DataImportJob(Base):
    __tablename__ = "data_import_jobs"

    id = Column(Integer, primary_key=True, index=True)
    import_type = Column(String(60), nullable=False)  # Users, Courses, Certifications, Jobs, Mock exam questions
    file_name = Column(String(255), nullable=False)
    uploaded_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(30), nullable=False, default="Pending")  # Pending, Processing, Completed, Failed
    total_rows = Column(Integer, default=0)
    successful_rows = Column(Integer, default=0)
    failed_rows = Column(Integer, default=0)
    error_report_json = Column(Text, default="[]")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    uploader = relationship("User")


class SystemSetting(Base):
    __tablename__ = "system_settings"

    id = Column(Integer, primary_key=True, index=True)
    setting_key = Column(String(100), unique=True, nullable=False)
    setting_value = Column(Text, nullable=False, default="")
    setting_type = Column(String(40), nullable=False, default="general")  # general, ai, security
    updated_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class FeatureFlag(Base):
    __tablename__ = "feature_flags"

    id = Column(Integer, primary_key=True, index=True)
    flag_key = Column(String(100), unique=True, nullable=False)
    flag_value = Column(Boolean, nullable=False, default=True)
    description = Column(String(255), default="")
    updated_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class AdminReport(Base):
    __tablename__ = "admin_reports"

    id = Column(Integer, primary_key=True, index=True)
    report_type = Column(String(100), nullable=False)
    title = Column(String(200), nullable=False)
    generated_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    payload_json = Column(Text, default="{}")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AgentConfig(Base):
    __tablename__ = "agent_configs"

    id = Column(Integer, primary_key=True, index=True)
    agent_name = Column(String(80), unique=True, nullable=False, index=True)
    display_name = Column(String(120), nullable=False)
    category = Column(String(60), nullable=False, default="Core AI")
    is_enabled = Column(Boolean, nullable=False, default=True)
    description = Column(String(255), default="")
    updated_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class ApiLog(Base):
    __tablename__ = "api_logs"

    id = Column(Integer, primary_key=True, index=True)
    method = Column(String(12), nullable=False)
    path = Column(String(255), nullable=False, index=True)
    status_code = Column(Integer, nullable=False, index=True)
    latency_ms = Column(Integer, nullable=False, default=0)
    error_detail = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class AiUsageLedger(Base):
    __tablename__ = "ai_usage_ledger"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    agent_type = Column(String(80), nullable=False, index=True)
    provider = Column(String(40), nullable=False, default="groq")
    model = Column(String(120), nullable=False, default="")
    model_tier = Column(String(20), nullable=False, default="heavy")
    prompt_tokens = Column(Integer, default=0, nullable=False)
    completion_tokens = Column(Integer, default=0, nullable=False)
    total_tokens = Column(Integer, default=0, nullable=False)
    latency_ms = Column(Integer, default=0, nullable=False)
    cache_hit = Column(Boolean, default=False, nullable=False)
    status = Column(String(30), default="success", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class ApiKeyConfig(Base):
    __tablename__ = "api_key_configs"

    id = Column(Integer, primary_key=True, index=True)
    label = Column(String(120), nullable=False)
    provider = Column(String(40), nullable=False, index=True)  # groq | openrouter | openai
    api_key = Column(Text, nullable=False)
    model_override = Column(String(120), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class SupportFeedbackTicket(Base):
    """Unified Feedback & Contact Us tickets with Admin/HOD smart routing."""

    __tablename__ = "support_feedback_tickets"

    id = Column(Integer, primary_key=True, index=True)
    ticket_code = Column(String(32), unique=True, nullable=False, index=True)
    kind = Column(String(20), nullable=False, default="feedback", index=True)  # feedback | contact
    category = Column(String(80), nullable=False, default="Feature Suggestion", index=True)
    routing_target = Column(String(20), nullable=False, default="admin", index=True)  # admin | department
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    sender_name = Column(String(120), nullable=False)
    sender_email = Column(String(160), nullable=False)
    sender_role = Column(String(30), nullable=False, default="guest")
    institution_id = Column(Integer, ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    page_url = Column(String(240), default="")
    rating = Column(Integer, nullable=True)  # 1..5 stars for feedback
    subject = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    status = Column(String(30), nullable=False, default="Open", index=True)  # Open | In Review | Resolved | Closed
    resolution_note = Column(Text, default="")
    resolved_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


def ensure_admin_columns(engine) -> None:
    """Idempotently add new columns to existing SQLite tables without losing Phase 1-3 data."""
    alterations = {
        "users": [
            ("institution", "VARCHAR(180) DEFAULT ''"),
            ("institution_id", "INTEGER"),
            ("department_id", "INTEGER"),
            ("must_change_password", "BOOLEAN DEFAULT 0 NOT NULL"),
            ("status", "VARCHAR(30) DEFAULT 'Active' NOT NULL"),
            ("updated_at", "DATETIME"),
            ("last_login", "DATETIME"),
        ],
        "courses": [
            ("status", "VARCHAR(30) DEFAULT 'Active' NOT NULL"),
            ("updated_at", "DATETIME"),
            ("department_id", "INTEGER"),
            ("semester", "INTEGER"),
            ("created_by_user_id", "INTEGER"),
            ("is_published", "BOOLEAN DEFAULT 1 NOT NULL"),
        ],
        "syllabus_documents": [
            ("department_id", "INTEGER"),
            ("uploaded_by_user_id", "INTEGER"),
            ("uploaded_by_name", "VARCHAR(120)"),
            ("uploaded_by_role", "VARCHAR(30)"),
        ],
        "certifications": [
            ("status", "VARCHAR(30) DEFAULT 'Active' NOT NULL"),
            ("updated_at", "DATETIME"),
        ],
        "jobs": [
            ("status", "VARCHAR(30) DEFAULT 'Active' NOT NULL"),
            ("soft_skills_csv", "TEXT"),
            ("hiring_rounds_json", "TEXT"),
        ],
        "mock_exams": [
            ("status", "VARCHAR(30) DEFAULT 'Active' NOT NULL"),
            ("updated_at", "DATETIME"),
        ],
        "questions": [
            ("difficulty", "VARCHAR(30) DEFAULT 'Intermediate' NOT NULL"),
            ("status", "VARCHAR(30) DEFAULT 'Active' NOT NULL"),
        ],
        "departments": [
            ("institution_id", "INTEGER"),
            ("hod_user_id", "INTEGER"),
            ("status", "VARCHAR(30) DEFAULT 'Active' NOT NULL"),
        ],
        "faculty_profiles": [
            ("department_id", "INTEGER"),
            ("hod_user_id", "INTEGER"),
        ],
        "student_profiles": [
            ("department_id", "INTEGER"),
            ("section", "VARCHAR(20) DEFAULT 'A'"),
            ("mentor_faculty_id", "INTEGER"),
        ],
        "programs": [
            ("status", "VARCHAR(30) DEFAULT 'Active' NOT NULL"),
        ],
        "agent_logs": [
            ("latency_ms", "INTEGER DEFAULT 42"),
            ("reviewed_by", "INTEGER"),
            ("reviewed_at", "DATETIME"),
        ],
        "exam_attempts": [
            ("blueprint_id", "INTEGER"),
            ("mode", "VARCHAR(20) DEFAULT 'exam' NOT NULL"),
            ("milestone_id", "INTEGER"),
            ("paper_snapshot_json", "TEXT DEFAULT '{}'"),
        ],
    }
    with engine.begin() as conn:
        for table, cols in alterations.items():
            existing = {row[1] for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()}
            for col_name, col_def in cols:
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}"))

    # Allow NULL faculty_id on syllabus_documents so HOD-uploaded shared semester syllabi don't require a FacultyProfile
    raw_conn = engine.raw_connection()
    try:
        cur = raw_conn.cursor()
        info = cur.execute("PRAGMA table_info(syllabus_documents)").fetchall()
        fac_col = next((row for row in info if row[1] == "faculty_id"), None)
        if fac_col and fac_col[3] == 1:  # notnull == 1
            cur.execute("PRAGMA foreign_keys=OFF")
            cur.execute("BEGIN")
            cur.execute(
                """
                CREATE TABLE syllabus_documents_new (
                    id INTEGER PRIMARY KEY,
                    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
                    faculty_id INTEGER REFERENCES faculty_profiles(id) ON DELETE SET NULL,
                    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
                    uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                    uploaded_by_name VARCHAR(120),
                    uploaded_by_role VARCHAR(30),
                    document_type VARCHAR(60) NOT NULL,
                    file_name VARCHAR(255) NOT NULL,
                    file_path VARCHAR(500) NOT NULL,
                    version_label VARCHAR(40) NOT NULL,
                    academic_year VARCHAR(20) NOT NULL,
                    semester INTEGER NOT NULL,
                    section VARCHAR(20),
                    parsing_status VARCHAR(30) NOT NULL,
                    parsing_error TEXT,
                    notes TEXT,
                    is_active BOOLEAN NOT NULL,
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
                """
            )
            cur.execute(
                """
                INSERT INTO syllabus_documents_new (
                    id, course_id, faculty_id, department_id, uploaded_by_user_id,
                    uploaded_by_name, uploaded_by_role, document_type, file_name, file_path,
                    version_label, academic_year, semester, section, parsing_status,
                    parsing_error, notes, is_active, created_at, updated_at
                )
                SELECT
                    id, course_id, faculty_id, department_id, uploaded_by_user_id,
                    uploaded_by_name, uploaded_by_role, document_type, file_name, file_path,
                    version_label, academic_year, semester, section, parsing_status,
                    parsing_error, notes, is_active, created_at, updated_at
                FROM syllabus_documents
                """
            )
            cur.execute("DROP TABLE syllabus_documents")
            cur.execute("ALTER TABLE syllabus_documents_new RENAME TO syllabus_documents")
            cur.execute("CREATE INDEX IF NOT EXISTS ix_syllabus_documents_id ON syllabus_documents (id)")
            cur.execute("CREATE INDEX IF NOT EXISTS ix_syllabus_documents_department_id ON syllabus_documents (department_id)")
            raw_conn.commit()
            cur.execute("PRAGMA foreign_keys=ON")
        # Ensure SQLite FTS5 virtual table exists for zero-cost local RAG retrieval
        cur.execute(
            """
            CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_chunks_fts USING fts5(
                chunk_id UNINDEXED,
                source_title,
                unit_title,
                skill_tag,
                chunk_text
            )
            """
        )
        raw_conn.commit()
    finally:
        raw_conn.close()
