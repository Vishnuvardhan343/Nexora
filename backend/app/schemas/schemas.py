from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


# --- Auth ---
class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2, description="College email or College ID")
    password: str = Field(..., min_length=4)


class UserOut(BaseModel):
    id: int
    full_name: str
    email: str
    college_id: str
    role: str
    department: Optional[str] = None
    institution: Optional[str] = None
    institution_id: Optional[int] = None
    department_id: Optional[int] = None
    must_change_password: bool = False
    created_at: datetime

    class Config:
        from_attributes = True


class SetupCredentialsRequest(BaseModel):
    current_password: str = Field(..., min_length=4)
    new_password: str = Field(..., min_length=6)
    new_email: Optional[str] = None


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=3)


class ResetPasswordTokenRequest(BaseModel):
    token: str = Field(..., min_length=10)
    new_password: str = Field(..., min_length=6)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- Skills & Profile ---
class SkillOut(BaseModel):
    id: int
    name: str
    category: str

    class Config:
        from_attributes = True


class StudentSkillItem(BaseModel):
    skill_name: str
    category: str = "Technical"
    proficiency: int = Field(default=65, ge=0, le=100)
    source: str = "self_declared"


class StudentProfileOut(BaseModel):
    id: int
    user_id: int
    full_name: str
    email: str
    college_id: str
    department: Optional[str] = None
    phone: str
    college: str
    degree: str
    branch: str
    semester: int
    graduation_year: int
    target_role: str
    bio: str
    profile_completeness: int
    skills: List[StudentSkillItem] = []


class StudentProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    college: Optional[str] = None
    degree: Optional[str] = None
    branch: Optional[str] = None
    semester: Optional[int] = Field(default=None, ge=1, le=12)
    graduation_year: Optional[int] = Field(default=None, ge=2024, le=2035)
    target_role: Optional[str] = None
    bio: Optional[str] = None
    skills: Optional[List[StudentSkillItem]] = None


# --- Courses ---
class CourseOut(BaseModel):
    id: int
    title: str
    provider: str
    description: str
    domain: str
    level: str
    duration: str
    price_type: str
    price: float
    url: str
    thumbnail_url: str
    skills: List[str] = []
    source_type: str
    rating: float
    match_score: Optional[int] = None
    reason: Optional[str] = None


# --- Certifications ---
class CertificationOut(BaseModel):
    id: int
    title: str
    provider: str
    skill_area: str
    level: str
    duration: str
    price_type: str
    price: float
    url: str
    badge_url: str
    match_score: Optional[int] = None
    reason: Optional[str] = None


# --- Exams ---
class ExamSummaryOut(BaseModel):
    id: int
    title: str
    domain: str
    duration_minutes: int
    total_questions: int
    difficulty: str
    latest_score: Optional[float] = None
    latest_attempt_id: Optional[int] = None


class QuestionOut(BaseModel):
    id: int
    question_text: str
    option_a: str
    option_b: str
    option_c: str
    option_d: str
    skill_tag: str
    question_format: str = "mcq"
    section_name: str = "Core Assessment"
    marks: int = 1
    code_snippet: str = ""
    scrambled_steps: List[str] = []
    left_items: List[str] = []
    right_options: List[str] = []
    hints: List[str] = []


class ExamDetailOut(BaseModel):
    id: int
    title: str
    domain: str
    duration_minutes: int
    total_questions: int
    difficulty: str
    attempt_id: Optional[int] = None
    mode: str = "exam"
    blueprint_id: Optional[int] = None
    questions: List[QuestionOut]


class ExamStartResponse(BaseModel):
    attempt_id: int
    exam_id: int
    started_at: datetime


class ExamAnswerItem(BaseModel):
    question_id: int
    selected_option: str  # A, B, C, D or ""


class ExamSubmitRequest(BaseModel):
    attempt_id: int
    answers: List[ExamAnswerItem]


class ExamReportOut(BaseModel):
    attempt_id: int
    exam_id: int
    exam_title: str
    domain: str
    score: float
    completed_at: Optional[datetime] = None
    report: Dict[str, Any]


# --- Resume ---
class ResumeContent(BaseModel):
    personal: Dict[str, Any] = {}
    education: List[Dict[str, Any]] = []
    skills: List[str] = []
    projects: List[Dict[str, Any]] = []
    certifications: List[Dict[str, Any]] = []
    experience: List[Dict[str, Any]] = []


class ResumeUpdateRequest(BaseModel):
    target_role: str
    content: ResumeContent
    job_description: str = ""


class ResumeAtsRequest(BaseModel):
    target_role: str
    content: ResumeContent
    job_description: str = ""


class ResumeAssistItemInput(BaseModel):
    item_type: Literal["project", "experience"] = "project"
    index: int = 0
    title: str = ""
    subtitle: str = ""
    meta: str = ""
    description: str = ""


class ResumeAssistRequest(BaseModel):
    mode: Literal["auto_draft", "rewrite_summary", "enhance_item", "tailor_jd"]
    target_role: str = "AI/ML Engineer"
    content: ResumeContent
    job_description: str = ""
    instruction: str = ""
    item: Optional[ResumeAssistItemInput] = None


class ResumeOut(BaseModel):
    id: int
    target_role: str
    content: Dict[str, Any]
    ats_score: int
    keywords: Dict[str, Any]
    updated_at: datetime


# --- Jobs ---
class JobRecommendationOut(BaseModel):
    id: int
    title: str
    company: str
    location: str
    employment_type: str
    salary_range: Optional[str] = None
    description: str
    required_skills: List[str]
    apply_url: str
    posted_at: datetime
    match_score: int
    missing_skills: List[str]
    soft_skills: List[str] = Field(default_factory=list)
    hiring_rounds: List[str] = Field(default_factory=list)
    communication_fit_score: int = 0
    reason: str


# --- Dashboard ---
class DashboardSummaryOut(BaseModel):
    student_name: str
    college_id: str
    target_role: str
    profile_completeness: int
    skill_readiness_score: int
    skill_categories: List[Dict[str, Any]]
    skill_gaps: List[str]
    recommended_courses: List[CourseOut]
    upcoming_exams: List[ExamSummaryOut]
    top_jobs: List[JobRecommendationOut]
    recent_attempts: List[Dict[str, Any]]
