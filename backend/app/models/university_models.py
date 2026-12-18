from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base
from app.models.models import utcnow


class UniversityProfile(Base):
    __tablename__ = "university_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    institution = Column(String(200), nullable=False, default="")
    designation = Column(String(120), nullable=False, default="Principal & Dean of Academic Affairs")
    office = Column(String(120), nullable=False, default="Academic Governance & Accreditation Office")
    phone = Column(String(30), default="")
    bio = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User")


class Department(Base):
    __tablename__ = "departments"

    id = Column(Integer, primary_key=True, index=True)
    institution_id = Column(Integer, ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True)
    institution = Column(String(200), nullable=False, default="")
    hod_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    name = Column(String(140), nullable=False, unique=True)
    code = Column(String(20), nullable=False, unique=True)
    status = Column(String(30), nullable=False, default="Active")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    programs = relationship("Program", back_populates="department", cascade="all, delete-orphan")
    summaries = relationship("DepartmentPerformanceSummary", back_populates="department", cascade="all, delete-orphan")


class Program(Base):
    __tablename__ = "programs"

    id = Column(Integer, primary_key=True, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(160), nullable=False)
    degree = Column(String(40), nullable=False, default="B.Tech")
    duration_years = Column(Integer, nullable=False, default=4)
    status = Column(String(30), nullable=False, default="Active")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    department = relationship("Department", back_populates="programs")


class DepartmentPerformanceSummary(Base):
    __tablename__ = "department_performance_summaries"

    id = Column(Integer, primary_key=True, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="CASCADE"), nullable=False)
    academic_year = Column(String(20), nullable=False, default="2026-2027")
    semester = Column(Integer, nullable=False, default=6)
    course_count = Column(Integer, default=0)
    faculty_count = Column(Integer, default=0)
    student_count = Column(Integer, default=0)
    average_curriculum_coverage = Column(Float, default=0.0)
    high_priority_gap_count = Column(Integer, default=0)
    pending_approval_count = Column(Integer, default=0)
    average_student_readiness = Column(Float, default=0.0)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    department = relationship("Department", back_populates="summaries")


class UniversityRecommendationReview(Base):
    __tablename__ = "university_recommendation_reviews"

    id = Column(Integer, primary_key=True, index=True)
    recommendation_id = Column(Integer, ForeignKey("recommendations.id", ondelete="CASCADE"), nullable=False)
    reviewer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action = Column(String(60), nullable=False)
    comment = Column(Text, default="")
    previous_status = Column(String(50), nullable=False)
    new_status = Column(String(50), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    reviewer = relationship("User")


class ApprovalDecision(Base):
    __tablename__ = "approval_decisions"

    id = Column(Integer, primary_key=True, index=True)
    recommendation_id = Column(Integer, ForeignKey("recommendations.id", ondelete="CASCADE"), nullable=False)
    university_reviewer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decision = Column(String(40), nullable=False)  # Approved, Rejected, Revision Requested
    rationale = Column(Text, nullable=False)
    conditions = Column(Text, default="")
    decided_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    reviewer = relationship("User")


class AccreditationReport(Base):
    __tablename__ = "accreditation_reports"

    id = Column(Integer, primary_key=True, index=True)
    report_type = Column(String(100), nullable=False)
    academic_year = Column(String(20), nullable=False, default="2026-2027")
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)
    generated_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    file_path = Column(String(500), default="")
    summary_json = Column(Text, default="{}")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class UniversityAuditLog(Base):
    __tablename__ = "university_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    role = Column(String(30), nullable=False, default="university")
    action = Column(String(140), nullable=False)
    entity_type = Column(String(80), nullable=False)
    entity_id = Column(Integer, nullable=True)
    previous_value_json = Column(Text, nullable=True)
    new_value_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User")
