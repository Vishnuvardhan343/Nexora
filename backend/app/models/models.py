from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow() -> datetime:
    """Return timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(160), unique=True, index=True, nullable=False)
    college_id = Column(String(60), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), nullable=False, index=True)  # student, faculty, hod, university, admin
    department = Column(String(120), nullable=True)
    institution = Column(String(180), nullable=True, default="")
    institution_id = Column(Integer, ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)
    must_change_password = Column(Boolean, nullable=False, default=False)
    status = Column(String(30), nullable=False, default="Active")  # Active, Inactive
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=True)
    last_login = Column(DateTime(timezone=True), nullable=True)

    student_profile = relationship("StudentProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")


class StudentProfile(Base):
    __tablename__ = "student_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    phone = Column(String(30), default="")
    college = Column(String(180), default="")
    degree = Column(String(120), default="")
    branch = Column(String(120), default="")
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)
    section = Column(String(20), default="A")
    semester = Column(Integer, default=1)
    graduation_year = Column(Integer, default=2027)
    mentor_faculty_id = Column(Integer, ForeignKey("faculty_profiles.id", ondelete="SET NULL"), nullable=True)
    target_role = Column(String(120), default="")
    bio = Column(Text, default="")
    profile_completeness = Column(Integer, default=0)

    user = relationship("User", back_populates="student_profile")
    skills = relationship("StudentSkill", back_populates="student", cascade="all, delete-orphan")
    exam_attempts = relationship("ExamAttempt", back_populates="student", cascade="all, delete-orphan")
    job_recommendations = relationship("JobRecommendation", back_populates="student", cascade="all, delete-orphan")
    resumes = relationship("Resume", back_populates="student", cascade="all, delete-orphan")
    recommendation_logs = relationship("RecommendationLog", back_populates="student", cascade="all, delete-orphan")
    course_enrollments = relationship("StudentCourseEnrollment", back_populates="student", cascade="all, delete-orphan")


class StudentCourseEnrollment(Base):
    __tablename__ = "student_course_enrollments"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    section = Column(String(20), nullable=False, default="A")
    semester = Column(Integer, nullable=False, default=1)
    academic_year = Column(String(20), nullable=False, default="2026-2027")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    student = relationship("StudentProfile", back_populates="course_enrollments")
    course = relationship("Course")


class Skill(Base):
    __tablename__ = "skills"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, index=True, nullable=False)
    category = Column(String(80), nullable=False, default="Technical")


class StudentSkill(Base):
    __tablename__ = "student_skills"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False)
    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="CASCADE"), nullable=False)
    proficiency = Column(Integer, default=60)  # 0-100
    source = Column(String(50), default="self_declared")  # self_declared, exam, syllabus

    student = relationship("StudentProfile", back_populates="skills")
    skill = relationship("Skill")


class Course(Base):
    __tablename__ = "courses"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    provider = Column(String(120), nullable=False)
    description = Column(Text, nullable=False)
    domain = Column(String(80), nullable=False, index=True)
    level = Column(String(40), nullable=False)  # Beginner, Intermediate, Advanced
    duration = Column(String(60), nullable=False)
    price_type = Column(String(20), nullable=False, default="free")  # free, paid
    price = Column(Float, default=0.0)
    url = Column(String(500), nullable=False)
    thumbnail_url = Column(String(500), nullable=False)
    skills_csv = Column(Text, nullable=False, default="")
    source_type = Column(String(30), nullable=False, index=True)  # syllabus, external, ai_built
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    semester = Column(Integer, nullable=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_published = Column(Boolean, default=True, nullable=False)
    rating = Column(Float, default=4.5)
    status = Column(String(30), nullable=False, default="Active")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=True)


class Certification(Base):
    __tablename__ = "certifications"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    provider = Column(String(120), nullable=False)
    skill_area = Column(String(80), nullable=False, index=True)
    level = Column(String(40), nullable=False)
    duration = Column(String(60), nullable=False)
    price_type = Column(String(20), nullable=False, index=True)  # free, paid
    price = Column(Float, default=0.0)
    url = Column(String(500), nullable=False)
    badge_url = Column(String(500), nullable=False)
    status = Column(String(30), nullable=False, default="Active")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=True)


class MockExam(Base):
    __tablename__ = "mock_exams"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    domain = Column(String(80), nullable=False, index=True)
    duration_minutes = Column(Integer, nullable=False, default=15)
    total_questions = Column(Integer, nullable=False, default=5)
    difficulty = Column(String(40), nullable=False, default="Intermediate")
    status = Column(String(30), nullable=False, default="Active")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=True)

    questions = relationship("Question", back_populates="exam", cascade="all, delete-orphan")


class Question(Base):
    __tablename__ = "questions"

    id = Column(Integer, primary_key=True, index=True)
    exam_id = Column(Integer, ForeignKey("mock_exams.id", ondelete="CASCADE"), nullable=False)
    question_text = Column(Text, nullable=False)
    option_a = Column(String(300), nullable=False)
    option_b = Column(String(300), nullable=False)
    option_c = Column(String(300), nullable=False)
    option_d = Column(String(300), nullable=False)
    correct_option = Column(String(1), nullable=False)  # A, B, C, D
    skill_tag = Column(String(80), nullable=False)
    difficulty = Column(String(30), nullable=False, default="Intermediate")
    status = Column(String(30), nullable=False, default="Active")
    explanation = Column(Text, nullable=False)

    exam = relationship("MockExam", back_populates="questions")


class ExamAttempt(Base):
    __tablename__ = "exam_attempts"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False)
    exam_id = Column(Integer, ForeignKey("mock_exams.id", ondelete="CASCADE"), nullable=False)
    blueprint_id = Column(Integer, nullable=True, index=True)
    mode = Column(String(20), default="exam", nullable=False)
    milestone_id = Column(Integer, nullable=True)
    paper_snapshot_json = Column(Text, default="{}")
    score = Column(Float, nullable=True)
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    report_json = Column(Text, nullable=True)

    student = relationship("StudentProfile", back_populates="exam_attempts")
    exam = relationship("MockExam")


class Job(Base):
    __tablename__ = "jobs"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(160), nullable=False)
    company = Column(String(140), nullable=False)
    location = Column(String(120), nullable=False)
    employment_type = Column(String(60), nullable=False)  # Full-time, Internship, Contract
    salary_range = Column(String(80), nullable=True)
    description = Column(Text, nullable=False)
    required_skills_csv = Column(Text, nullable=False)
    soft_skills_csv = Column(Text, nullable=True)
    hiring_rounds_json = Column(Text, nullable=True)
    apply_url = Column(String(500), nullable=False)
    status = Column(String(30), nullable=False, default="Active")
    posted_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class MockInterviewSession(Base):
    __tablename__ = "mock_interview_sessions"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    target_role = Column(String(140), nullable=False)
    round_type = Column(String(60), nullable=False)  # HR / Behavioral | Technical Explanation | Project Walkthrough
    question = Column(Text, nullable=False)
    answer_text = Column(Text, nullable=False)
    clarity_score = Column(Integer, nullable=False, default=0)
    star_score = Column(Integer, nullable=False, default=0)
    confidence_score = Column(Integer, nullable=False, default=0)
    overall_score = Column(Integer, nullable=False, default=0)
    feedback_json = Column(Text, nullable=False, default="{}")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class JobRecommendation(Base):
    __tablename__ = "job_recommendations"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False)
    match_score = Column(Float, nullable=False)
    missing_skills = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    student = relationship("StudentProfile", back_populates="job_recommendations")
    job = relationship("Job")


class Resume(Base):
    __tablename__ = "resumes"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False)
    target_role = Column(String(120), nullable=False)
    content_json = Column(Text, nullable=False)
    ats_score = Column(Integer, default=0)
    keywords_json = Column(Text, default="{}")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    student = relationship("StudentProfile", back_populates="resumes")


class RecommendationLog(Base):
    __tablename__ = "recommendation_logs"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="SET NULL"), nullable=True)
    agent_type = Column(String(80), nullable=False, index=True)
    input_json = Column(Text, nullable=False)
    output_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    student = relationship("StudentProfile", back_populates="recommendation_logs")


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User")
