from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base
from app.models.models import utcnow


class FacultyProfile(Base):
    __tablename__ = "faculty_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    designation = Column(String(120), default="Assistant Professor")
    phone = Column(String(30), default="")
    bio = Column(Text, default="")
    college = Column(String(180), default="")
    department = Column(String(120), default="")
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)
    hod_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", foreign_keys=[user_id])
    assignments = relationship("FacultyCourseAssignment", back_populates="faculty", cascade="all, delete-orphan")


class FacultyCourseAssignment(Base):
    __tablename__ = "faculty_course_assignments"

    id = Column(Integer, primary_key=True, index=True)
    faculty_id = Column(Integer, ForeignKey("faculty_profiles.id", ondelete="CASCADE"), nullable=False)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    section = Column(String(20), default="A")
    academic_year = Column(String(20), default="2026-2027")
    semester = Column(Integer, default=6)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    faculty = relationship("FacultyProfile", back_populates="assignments")
    course = relationship("Course")


class SyllabusDocument(Base):
    __tablename__ = "syllabus_documents"

    id = Column(Integer, primary_key=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    faculty_id = Column(Integer, ForeignKey("faculty_profiles.id", ondelete="SET NULL"), nullable=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    uploaded_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    uploaded_by_name = Column(String(120), nullable=True)
    uploaded_by_role = Column(String(30), nullable=True)
    document_type = Column(String(60), nullable=False)  # Syllabus, Lab Manual, Course Outcomes, Previous Question Paper, Other
    file_name = Column(String(255), nullable=False)
    file_path = Column(String(500), nullable=False)
    version_label = Column(String(40), nullable=False, default="v1.0")
    academic_year = Column(String(20), nullable=False, default="2026-2027")
    semester = Column(Integer, nullable=False, default=6)
    section = Column(String(20), default="ALL")
    parsing_status = Column(String(30), nullable=False, default="Uploaded")  # Uploaded, Processing, Parsed, Failed
    parsing_error = Column(Text, nullable=True)
    notes = Column(Text, default="")
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    course = relationship("Course")
    faculty = relationship("FacultyProfile")
    parsed_syllabus = relationship("ParsedSyllabus", back_populates="document", uselist=False, cascade="all, delete-orphan")


class ParsedSyllabus(Base):
    __tablename__ = "parsed_syllabus"

    id = Column(Integer, primary_key=True, index=True)
    document_id = Column(Integer, ForeignKey("syllabus_documents.id", ondelete="CASCADE"), unique=True, nullable=False)
    course_title = Column(String(200), nullable=False)
    course_code = Column(String(40), nullable=False)
    credits = Column(Integer, default=4)
    outcomes_json = Column(Text, default="[]")
    units_json = Column(Text, default="[]")
    labs_json = Column(Text, default="[]")
    references_json = Column(Text, default="[]")
    assessment_structure_json = Column(Text, default="{}")
    confidence_json = Column(Text, default="{}")
    confirmed_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    document = relationship("SyllabusDocument", back_populates="parsed_syllabus")


class IndustryRequirement(Base):
    __tablename__ = "industry_requirements"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    source_type = Column(String(60), nullable=False)  # Job Market, Industry Report, Skills Framework
    source_name = Column(String(160), nullable=False)
    source_url = Column(String(500), nullable=False)
    domain = Column(String(100), nullable=False, index=True)
    required_skills_csv = Column(Text, nullable=False)
    evidence_text = Column(Text, nullable=False)
    published_date = Column(String(30), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class SkillGapAnalysis(Base):
    __tablename__ = "skill_gap_analyses"

    id = Column(Integer, primary_key=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    syllabus_document_id = Column(Integer, ForeignKey("syllabus_documents.id", ondelete="CASCADE"), nullable=False)
    faculty_id = Column(Integer, ForeignKey("faculty_profiles.id", ondelete="CASCADE"), nullable=False)
    academic_year = Column(String(20), nullable=False, default="2026-2027")
    semester = Column(Integer, nullable=False, default=6)
    status = Column(String(40), nullable=False, default="Completed")
    summary_json = Column(Text, default="{}")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    course = relationship("Course")
    document = relationship("SyllabusDocument")
    items = relationship("SkillGapItem", back_populates="analysis", cascade="all, delete-orphan")


class SkillGapItem(Base):
    __tablename__ = "skill_gap_items"

    id = Column(Integer, primary_key=True, index=True)
    analysis_id = Column(Integer, ForeignKey("skill_gap_analyses.id", ondelete="CASCADE"), nullable=False)
    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="CASCADE"), nullable=False)
    gap_type = Column(String(60), nullable=False)  # Missing, Outdated, Partially Covered
    severity = Column(String(30), nullable=False)  # Low, Medium, High, Critical
    confidence_score = Column(Float, default=0.85)
    evidence_source = Column(String(255), nullable=False)
    current_coverage = Column(Text, nullable=False)
    expected_coverage = Column(Text, nullable=False)
    recommended_action_type = Column(String(60), nullable=False)  # Add Theory, Add Lab, Update Existing Unit, Remove Outdated Topic, No Action
    faculty_decision = Column(String(40), default="Pending")  # Pending, Accepted, Rejected, False Positive, Deferred
    faculty_note = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    analysis = relationship("SkillGapAnalysis", back_populates="items")
    skill = relationship("Skill")


class Recommendation(Base):
    __tablename__ = "recommendations"

    id = Column(Integer, primary_key=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    analysis_id = Column(Integer, ForeignKey("skill_gap_analyses.id", ondelete="SET NULL"), nullable=True)
    faculty_id = Column(Integer, ForeignKey("faculty_profiles.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(220), nullable=False)
    recommendation_type = Column(String(60), nullable=False)  # Add Theory, Add Lab, Update Existing Unit, Remove Outdated Topic
    priority = Column(String(30), nullable=False, default="High")  # Low, Medium, High, Critical
    problem_statement = Column(Text, nullable=False)
    proposed_change = Column(Text, nullable=False)
    evidence_json = Column(Text, default="{}")
    estimated_effort = Column(String(80), default="2 weeks / 4 lab hours")
    impact_summary = Column(Text, default="")
    ai_confidence = Column(Float, default=0.88)
    status = Column(String(50), nullable=False, default="Draft")  # Draft, Under Faculty Review, Needs Revision, Forwarded to Management, Management Approved, Management Rejected
    assigned_reviewer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    due_date = Column(String(30), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    course = relationship("Course")
    reviews = relationship("RecommendationReview", back_populates="recommendation", cascade="all, delete-orphan")


class RecommendationReview(Base):
    __tablename__ = "recommendation_reviews"

    id = Column(Integer, primary_key=True, index=True)
    recommendation_id = Column(Integer, ForeignKey("recommendations.id", ondelete="CASCADE"), nullable=False)
    reviewer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action = Column(String(60), nullable=False)
    comment = Column(Text, default="")
    previous_status = Column(String(50), nullable=False)
    new_status = Column(String(50), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    recommendation = relationship("Recommendation", back_populates="reviews")
    reviewer = relationship("User")


class CourseSkillMapping(Base):
    __tablename__ = "course_skill_mappings"

    id = Column(Integer, primary_key=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    unit_or_topic = Column(String(200), nullable=False)
    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="CASCADE"), nullable=False)
    mapping_source = Column(String(30), nullable=False, default="AI")  # AI, Faculty
    confidence_score = Column(Float, default=0.85)
    verification_status = Column(String(30), nullable=False, default="Unverified")  # Unverified, Verified, Incorrect
    verified_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    course = relationship("Course")
    skill = relationship("Skill")


class CurriculumImpactSimulation(Base):
    __tablename__ = "curriculum_impact_simulations"

    id = Column(Integer, primary_key=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    faculty_id = Column(Integer, ForeignKey("faculty_profiles.id", ondelete="CASCADE"), nullable=False)
    recommendation_id = Column(Integer, ForeignKey("recommendations.id", ondelete="SET NULL"), nullable=True)
    change_type = Column(String(60), nullable=False)
    change_description = Column(Text, nullable=False)
    before_coverage_json = Column(Text, default="{}")
    after_coverage_json = Column(Text, default="{}")
    remaining_gaps_json = Column(Text, default="[]")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    course = relationship("Course")


class StudentPerformanceSnapshot(Base):
    __tablename__ = "student_performance_snapshots"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    academic_year = Column(String(20), nullable=False, default="2026-2027")
    semester = Column(Integer, nullable=False, default=6)
    average_score = Column(Float, nullable=False, default=70.0)
    pass_status = Column(String(20), nullable=False, default="Pass")  # Pass, At Risk
    weakest_skill_id = Column(Integer, ForeignKey("skills.id", ondelete="SET NULL"), nullable=True)
    strongest_skill_id = Column(Integer, ForeignKey("skills.id", ondelete="SET NULL"), nullable=True)
    last_assessed_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    student = relationship("StudentProfile")
    course = relationship("Course")
    weakest_skill = relationship("Skill", foreign_keys=[weakest_skill_id])
    strongest_skill = relationship("Skill", foreign_keys=[strongest_skill_id])


class FacultyIntervention(Base):
    __tablename__ = "faculty_interventions"

    id = Column(Integer, primary_key=True, index=True)
    faculty_id = Column(Integer, ForeignKey("faculty_profiles.id", ondelete="CASCADE"), nullable=False)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="SET NULL"), nullable=True)
    intervention_type = Column(String(80), nullable=False)
    notes = Column(Text, default="")
    status = Column(String(30), nullable=False, default="Open")  # Open, In Progress, Resolved, Dismissed
    due_date = Column(String(30), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    student = relationship("StudentProfile")
    course = relationship("Course")
    skill = relationship("Skill")


class FacultyReport(Base):
    __tablename__ = "faculty_reports"

    id = Column(Integer, primary_key=True, index=True)
    faculty_id = Column(Integer, ForeignKey("faculty_profiles.id", ondelete="CASCADE"), nullable=False)
    report_type = Column(String(80), nullable=False)
    title = Column(String(200), nullable=False)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="SET NULL"), nullable=True)
    academic_year = Column(String(20), default="2026-2027")
    semester = Column(Integer, default=6)
    payload_json = Column(Text, default="{}")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    role = Column(String(30), nullable=False)
    action = Column(String(120), nullable=False)
    entity_type = Column(String(80), nullable=False)
    entity_id = Column(Integer, nullable=True)
    previous_value_json = Column(Text, nullable=True)
    new_value_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", foreign_keys=[user_id])


class AgentLog(Base):
    __tablename__ = "agent_logs"

    id = Column(Integer, primary_key=True, index=True)
    agent_name = Column(String(80), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    input_json = Column(Text, nullable=False)
    output_json = Column(Text, nullable=False)
    status = Column(String(30), nullable=False, default="success")
    latency_ms = Column(Integer, nullable=True, default=42)
    error_message = Column(Text, nullable=True)
    reviewed_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class StudentInterestLog(Base):
    __tablename__ = "student_interest_logs"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    source_type = Column(String(40), nullable=False)  # learning_path, custom_exam, profile_goal
    domain = Column(String(120), nullable=False, index=True)
    topic_wish = Column(Text, default="")
    target_role = Column(String(120), default="")
    semester = Column(Integer, default=1)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    student = relationship("StudentProfile")


class FacultyTrainingRequest(Base):
    __tablename__ = "faculty_training_requests"

    id = Column(Integer, primary_key=True, index=True)
    faculty_id = Column(Integer, ForeignKey("faculty_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)
    request_type = Column(String(80), nullable=False)  # Conduct Student Session, Faculty Upskilling / FDP, Workshop / Bootcamp
    title = Column(String(220), nullable=False)
    domain = Column(String(120), nullable=False)
    target_audience = Column(String(140), default="All Semesters")
    student_demand_count = Column(Integer, default=0)
    agenda_json = Column(Text, default="[]")
    required_resources = Column(Text, default="")
    preferred_dates = Column(String(120), default="")
    justification = Column(Text, nullable=False)
    status = Column(String(40), nullable=False, default="Pending")  # Pending, Approved, Rejected, Revision Requested, Scheduled
    reviewed_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    review_comment = Column(Text, default="")
    decided_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    faculty = relationship("FacultyProfile")
    reviewer = relationship("User", foreign_keys=[reviewed_by])
