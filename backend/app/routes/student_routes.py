import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agents import (
    AIQuotaExceededError,
    CertificationAgent,
    CourseAgent,
    DynamicExamAgent,
    JobAgent,
    LearningPathAgent,
    ResumeAgent,
    ResumeAssistantAgent,
    SkillAnalysisAgent,
)
from app.agents.faculty_agents import normalize_parsed_units
from app.agents.interview_coach_agent import InterviewCoachAgent
from app.agents.resume_agent import evaluate_resume_ats_deterministic
from app.auth.security import require_role
from app.database import get_db
from app.models.faculty_models import IndustryRequirement, ParsedSyllabus, StudentInterestLog, SyllabusDocument
from app.models.learning_models import (
    AiCourseLesson,
    AiCourseModule,
    LearningPathMilestone,
    LearningResource,
    StudentCourseLessonProgress,
    StudentLearningPath,
)
from app.models.models import (
    Certification,
    Course,
    ExamAttempt,
    Job,
    JobRecommendation,
    MockExam,
    MockInterviewSession,
    Question,
    RecommendationLog,
    Resume,
    Skill,
    StudentCourseEnrollment,
    StudentProfile,
    StudentSkill,
    User,
)
from app.schemas.schemas import (
    CertificationOut,
    CourseOut,
    DashboardSummaryOut,
    ExamDetailOut,
    ExamReportOut,
    ExamStartResponse,
    ExamSubmitRequest,
    ExamSummaryOut,
    JobRecommendationOut,
    QuestionOut,
    ResumeAssistRequest,
    ResumeAtsRequest,
    ResumeOut,
    ResumeUpdateRequest,
    StudentProfileOut,
    StudentProfileUpdate,
)
from app.services.pdf_service import generate_resume_pdf
from app.services.profile_service import calculate_profile_completeness, serialize_student_profile

router = APIRouter(prefix="/api/student", tags=["Student"])


def _get_or_create_student_profile(user: User, db: Session) -> StudentProfile:
    profile = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    if profile is None:
        profile = StudentProfile(user_id=user.id, target_role="")
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


def _visible_courses_query(db: Session, current_user: User, profile: Optional[StudentProfile] = None):
    if profile and profile.department_id:
        return db.query(Course).filter(
            (Course.is_published.is_(True) & ((Course.department_id.is_(None)) | (Course.department_id == profile.department_id)))
            | (Course.created_by_user_id == current_user.id)
        )
    return db.query(Course).filter(
        (Course.is_published.is_(True)) | (Course.created_by_user_id == current_user.id)
    )


def _student_skill_names(profile: StudentProfile) -> List[str]:
    return [ss.skill.name for ss in profile.skills if ss.skill is not None]


def _serialize_course(c: Course) -> Dict[str, Any]:
    return {
        "id": c.id,
        "title": c.title,
        "provider": c.provider,
        "description": c.description,
        "domain": c.domain,
        "level": c.level,
        "duration": c.duration,
        "price_type": c.price_type,
        "price": c.price,
        "url": c.url,
        "thumbnail_url": c.thumbnail_url,
        "skills": [s.strip() for s in (c.skills_csv or "").split(",") if s.strip()],
        "source_type": c.source_type,
        "rating": c.rating,
    }


def _serialize_cert(c: Certification) -> Dict[str, Any]:
    return {
        "id": c.id,
        "title": c.title,
        "provider": c.provider,
        "skill_area": c.skill_area,
        "level": c.level,
        "duration": c.duration,
        "price_type": c.price_type,
        "price": c.price,
        "url": c.url,
        "badge_url": c.badge_url,
    }


def _compute_skill_gaps(profile: StudentProfile, db: Session) -> List[str]:
    """Compute gaps by comparing student skills against industry requirements and syllabus courses."""
    student_skills_lower = {s.lower() for s in _student_skill_names(profile)}
    required_pool: List[str] = []

    for req in db.query(IndustryRequirement).all():
        for s in (req.required_skills_csv or "").split(","):
            s_clean = s.strip()
            if s_clean and s_clean not in required_pool:
                required_pool.append(s_clean)

    for c in (
        db.query(Course)
        .filter((Course.is_published.is_(True)) | (Course.created_by_user_id == profile.user_id))
        .all()
    ):
        for s in (c.skills_csv or "").split(","):
            s_clean = s.strip()
            if s_clean and s_clean not in required_pool:
                required_pool.append(s_clean)

    return [kw for kw in required_pool if kw.lower() not in student_skills_lower][:12]


def _gather_faculty_syllabus_context(
    db: Session,
    student_semester: int,
    department_id: Optional[int] = None,
) -> Dict[str, List[Dict[str, Any]]]:
    """Collect shared dept syllabi split into current semester and upcoming (e.g. 2nd-year+) semesters."""
    current_syllabus: List[Dict[str, Any]] = []
    upcoming_syllabus: List[Dict[str, Any]] = []

    q = db.query(SyllabusDocument).filter(SyllabusDocument.is_active.is_(True))
    if department_id is not None:
        q = q.filter((SyllabusDocument.department_id == department_id) | (SyllabusDocument.department_id.is_(None)))
    docs = q.order_by(SyllabusDocument.semester.asc()).all()
    for doc in docs:
        parsed = doc.parsed_syllabus
        course = doc.course
        entry: Dict[str, Any] = {
            "course_title": parsed.course_title if parsed else (course.title if course else doc.file_name),
            "course_code": parsed.course_code if parsed else "",
            "domain": course.domain if course else "General",
            "semester": doc.semester,
            "academic_year_level": (doc.semester + 1) // 2,
            "skills": [s.strip() for s in (course.skills_csv or "").split(",") if s.strip()] if course else [],
        }
        if parsed:
            try:
                entry["outcomes"] = json.loads(parsed.outcomes_json or "[]")[:4]
                norm_units = normalize_parsed_units(json.loads(parsed.units_json or "[]"))
                entry["units"] = [
                    {
                        "unit": u["unit"],
                        "lessons": [
                            {"lesson": l["lesson_title"], "topics": l["topics"][:8]}
                            for l in (u.get("lessons") or [])[:5]
                        ],
                        "topics": (u.get("topics") or [])[:12],
                    }
                    for u in norm_units[:8]
                ]
            except Exception:
                pass
        if doc.semester <= student_semester:
            current_syllabus.append(entry)
        else:
            upcoming_syllabus.append(entry)

    # Also include syllabus-tagged Course rows if no SyllabusDocument exists for a domain
    if not current_syllabus and not upcoming_syllabus:
        cq = db.query(Course).filter(Course.source_type == "syllabus")
        if department_id is not None:
            cq = cq.filter((Course.department_id == department_id) | (Course.department_id.is_(None)))
        for c in cq.all():
            target_list = upcoming_syllabus if (c.semester and c.semester > student_semester) else current_syllabus
            target_list.append({
                "course_title": c.title,
                "domain": c.domain,
                "semester": c.semester or student_semester,
                "level": c.level,
                "skills": [s.strip() for s in (c.skills_csv or "").split(",") if s.strip()],
            })

    return {"current_syllabus": current_syllabus, "upcoming_syllabus": upcoming_syllabus}


# --- Dashboard Overview ---
_DASHBOARD_AGENT_CACHE: Dict[int, Dict[str, Any]] = {}


@router.get("/dashboard", response_model=DashboardSummaryOut)
def get_student_dashboard(
    refresh: bool = Query(default=False),
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    profile_dto = serialize_student_profile(current_user, profile, db)
    skill_names = _student_skill_names(profile)
    skill_gaps = _compute_skill_gaps(profile, db)

    # Category readiness for Recharts
    cat_buckets: Dict[str, List[int]] = {}
    for ss in profile.skills:
        if ss.skill:
            cat_buckets.setdefault(ss.skill.category, []).append(ss.proficiency)

    skill_categories = [
        {"category": cat, "readiness": round(sum(vals) / len(vals))}
        for cat, vals in cat_buckets.items()
    ]
    if not skill_categories:
        skill_categories = [{"category": "General", "readiness": 40}]

    avg_proficiency = (
        round(sum(ss.proficiency for ss in profile.skills) / len(profile.skills))
        if profile.skills
        else 45
    )
    total_tracked = len(skill_names) + len(skill_gaps)
    role_coverage = round((len(skill_names) / max(total_tracked, 1)) * 100)
    skill_readiness_score = max(25, min(98, round(avg_proficiency * 0.65 + role_coverage * 0.35)))

    cache_key = (profile.target_role or "", profile.semester, tuple(sorted(skill_names)))
    cached = _DASHBOARD_AGENT_CACHE.get(profile.id)
    now_ts = datetime.now(timezone.utc).timestamp()

    if not refresh and cached and cached.get("key") == cache_key and (now_ts - cached.get("ts", 0)) < 600:
        recommended_courses = cached["courses"]
        top_jobs = cached["jobs"]
    else:
        # Top courses via CourseAgent
        all_courses = [_serialize_course(c) for c in _visible_courses_query(db, current_user, profile).all()]
        course_res = CourseAgent().run(
            {
                "student_skills": skill_names,
                "target_role": profile.target_role,
                "semester": profile.semester,
                "syllabus_gaps": skill_gaps,
                "courses": all_courses,
            },
            db=db,
            student_id=profile.id,
        )
        recommended_courses = [CourseOut(**c) for c in course_res["courses"][:4]]

        # Top Jobs via JobAgent
        resume = db.query(Resume).filter(Resume.student_id == profile.id).first()
        resume_skills: List[str] = []
        if resume:
            try:
                resume_skills = json.loads(resume.content_json).get("skills", [])
            except Exception:
                resume_skills = []

        jobs_payload = [
            {
                "id": j.id,
                "title": j.title,
                "company": j.company,
                "location": j.location,
                "employment_type": j.employment_type,
                "salary_range": j.salary_range,
                "description": j.description,
                "required_skills": [s.strip() for s in j.required_skills_csv.split(",") if s.strip()],
                "apply_url": j.apply_url,
                "posted_at": j.posted_at,
            }
            for j in db.query(Job).all()
        ]
        job_res = JobAgent().run(
            {
                "student_skills": skill_names,
                "resume_skills": resume_skills,
                "target_role": profile.target_role,
                "semester": profile.semester,
                "jobs": jobs_payload,
            },
            db=db,
            student_id=profile.id,
        )
        top_jobs = [JobRecommendationOut(**j) for j in job_res["jobs"][:3]]

        _DASHBOARD_AGENT_CACHE[profile.id] = {
            "key": cache_key,
            "ts": now_ts,
            "courses": recommended_courses,
            "jobs": top_jobs,
        }

    # Exams
    exams = db.query(MockExam).all()
    attempts = (
        db.query(ExamAttempt)
        .filter(ExamAttempt.student_id == profile.id, ExamAttempt.completed_at.isnot(None))
        .order_by(ExamAttempt.completed_at.desc())
        .all()
    )
    latest_by_exam: Dict[int, ExamAttempt] = {}
    for att in attempts:
        if att.exam_id not in latest_by_exam:
            latest_by_exam[att.exam_id] = att

    upcoming_exams = [
        ExamSummaryOut(
            id=e.id,
            title=e.title,
            domain=e.domain,
            duration_minutes=e.duration_minutes,
            total_questions=e.total_questions,
            difficulty=e.difficulty,
            latest_score=latest_by_exam[e.id].score if e.id in latest_by_exam else None,
            latest_attempt_id=latest_by_exam[e.id].id if e.id in latest_by_exam else None,
        )
        for e in exams
    ]

    recent_attempts = [
        {
            "attempt_id": a.id,
            "exam_id": a.exam_id,
            "exam_title": a.exam.title if a.exam else "Mock Exam",
            "score": a.score,
            "completed_at": a.completed_at.isoformat() if a.completed_at else None,
        }
        for a in attempts[:3]
    ]

    interview_rows = (
        db.query(MockInterviewSession)
        .filter(MockInterviewSession.student_id == profile.id)
        .all()
    )
    if interview_rows:
        avg_comm = round(sum(r.overall_score for r in interview_rows) / len(interview_rows))
        skill_categories = list(skill_categories) + [{"category": "Interview & Comm", "readiness": avg_comm}]

    return DashboardSummaryOut(
        student_name=current_user.full_name,
        college_id=current_user.college_id,
        target_role=profile.target_role or "Not Set",
        profile_completeness=profile_dto.profile_completeness,
        skill_readiness_score=skill_readiness_score,
        skill_categories=skill_categories,
        skill_gaps=skill_gaps[:6],
        recommended_courses=recommended_courses,
        upcoming_exams=upcoming_exams,
        top_jobs=top_jobs,
        recent_attempts=recent_attempts,
    )


# --- Profile ---
@router.get("/profile", response_model=StudentProfileOut)
def get_student_profile(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    return serialize_student_profile(current_user, profile, db)


@router.get("/academic-links")
def get_student_academic_links(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    """Return the student's department, assigned Faculty Mentor, and Subject In-Charge teachers."""
    from app.models.faculty_models import FacultyCourseAssignment, FacultyProfile
    from app.models.models import StudentCourseEnrollment

    profile = _get_or_create_student_profile(current_user, db)
    mentor_info = None
    if profile.mentor_faculty_id:
        mfp = db.query(FacultyProfile).filter(FacultyProfile.id == profile.mentor_faculty_id).first()
        if mfp and mfp.user:
            mentor_info = {
                "full_name": mfp.user.full_name,
                "email": mfp.user.email,
                "college_id": mfp.user.college_id,
                "designation": mfp.designation,
            }

    subject_teachers: List[Dict[str, Any]] = []
    enrolls = db.query(StudentCourseEnrollment).filter(StudentCourseEnrollment.student_id == profile.id).all()
    for e in enrolls:
        assign = (
            db.query(FacultyCourseAssignment)
            .filter(
                FacultyCourseAssignment.course_id == e.course_id,
                FacultyCourseAssignment.section == e.section,
                FacultyCourseAssignment.semester == e.semester,
            )
            .first()
        )
        if assign and assign.faculty and assign.faculty.user:
            subject_teachers.append(
                {
                    "course_title": e.course.title if e.course else "",
                    "semester": e.semester,
                    "section": e.section,
                    "faculty_name": assign.faculty.user.full_name,
                    "faculty_email": assign.faculty.user.email,
                }
            )

    return {
        "department": current_user.department or profile.branch,
        "semester": profile.semester,
        "section": profile.section or "A",
        "mentor_faculty": mentor_info,
        "subject_teachers": subject_teachers,
    }


@router.put("/profile", response_model=StudentProfileOut)
def update_student_profile(
    payload: StudentProfileUpdate,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)

    if payload.full_name is not None and payload.full_name.strip():
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        profile.phone = payload.phone.strip()
    if payload.college is not None:
        profile.college = payload.college.strip()
    if payload.degree is not None:
        profile.degree = payload.degree.strip()
    if payload.branch is not None:
        profile.branch = payload.branch.strip()
    if payload.semester is not None:
        profile.semester = payload.semester
    if payload.graduation_year is not None:
        profile.graduation_year = payload.graduation_year
    if payload.target_role is not None:
        profile.target_role = payload.target_role.strip()
        if profile.target_role:
            db.add(
                StudentInterestLog(
                    student_id=profile.id,
                    source_type="profile_goal",
                    domain=profile.target_role,
                    topic_wish=f"Target role goal: {profile.target_role}",
                    target_role=profile.target_role,
                    semester=profile.semester,
                )
            )
    if payload.bio is not None:
        profile.bio = payload.bio.strip()

    if payload.skills is not None:
        db.query(StudentSkill).filter(StudentSkill.student_id == profile.id).delete()
        seen = set()
        for item in payload.skills:
            sname = item.skill_name.strip()
            if not sname or sname.lower() in seen:
                continue
            seen.add(sname.lower())
            skill = db.query(Skill).filter(Skill.name.ilike(sname)).first()
            if not skill:
                skill = Skill(name=sname, category=item.category or "Technical")
                db.add(skill)
                db.flush()
            db.add(
                StudentSkill(
                    student_id=profile.id,
                    skill_id=skill.id,
                    proficiency=item.proficiency,
                    source=item.source or "self_declared",
                )
            )

    db.flush()
    db.refresh(profile)
    profile.profile_completeness = calculate_profile_completeness(profile, len(profile.skills))
    db.commit()
    db.refresh(profile)
    return serialize_student_profile(current_user, profile, db)


# --- Courses ---
@router.get("/courses", response_model=List[CourseOut])
def list_courses(
    source_type: Optional[str] = Query(default=None),
    domain: Optional[str] = Query(default=None),
    level: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = db.query(StudentProfile).filter(StudentProfile.user_id == current_user.id).first()
    query = _visible_courses_query(db, current_user, sp)
    if source_type and source_type != "all":
        query = query.filter(Course.source_type == source_type)
    if domain and domain != "all":
        query = query.filter(Course.domain == domain)
    if level and level != "all":
        query = query.filter(Course.level == level)
    courses = query.all()

    results = []
    for c in courses:
        dto = _serialize_course(c)
        if q:
            haystack = f"{dto['title']} {dto['description']} {dto['domain']} {' '.join(dto['skills'])}".lower()
            if q.lower() not in haystack:
                continue
        results.append(CourseOut(**dto))
    return results


@router.get("/courses/recommendations", response_model=List[CourseOut])
def recommend_courses(
    source_type: Optional[str] = Query(default=None),
    domain: Optional[str] = Query(default=None),
    level: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    courses_query = _visible_courses_query(db, current_user, profile)
    if source_type and source_type != "all":
        courses_query = courses_query.filter(Course.source_type == source_type)
    courses = [_serialize_course(c) for c in courses_query.all()]

    agent_out = CourseAgent().run(
        {
            "student_skills": _student_skill_names(profile),
            "target_role": profile.target_role,
            "semester": profile.semester,
            "syllabus_gaps": _compute_skill_gaps(profile, db),
            "search_keyword": q or "",
            "domain_filter": domain or "all",
            "level_filter": level or "all",
            "courses": courses,
        },
        db=db,
        student_id=profile.id,
    )
    return [CourseOut(**c) for c in agent_out["courses"]]


# --- Certifications ---
@router.get("/certifications", response_model=List[CertificationOut])
def list_certifications(
    price_type: Optional[str] = Query(default=None),
    skill_area: Optional[str] = Query(default=None),
    level: Optional[str] = Query(default=None),
    provider: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    query = db.query(Certification)
    if price_type and price_type != "all":
        query = query.filter(Certification.price_type == price_type)
    if skill_area and skill_area != "all":
        query = query.filter(Certification.skill_area.ilike(f"%{skill_area}%"))
    if level and level != "all":
        query = query.filter(Certification.level == level)
    if provider and provider != "all":
        query = query.filter(Certification.provider.ilike(f"%{provider}%"))
    return [CertificationOut(**_serialize_cert(c)) for c in query.all()]


@router.get("/certifications/recommendations", response_model=List[CertificationOut])
def recommend_certifications(
    price_type: Optional[str] = Query(default=None),
    skill_area: Optional[str] = Query(default=None),
    level: Optional[str] = Query(default=None),
    provider: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    query = db.query(Certification)
    if price_type and price_type != "all":
        query = query.filter(Certification.price_type == price_type)
    if skill_area and skill_area != "all":
        query = query.filter(Certification.skill_area.ilike(f"%{skill_area}%"))
    if level and level != "all":
        query = query.filter(Certification.level == level)
    if provider and provider != "all":
        query = query.filter(Certification.provider.ilike(f"%{provider}%"))

    certs = [_serialize_cert(c) for c in query.all()]
    agent_out = CertificationAgent().run(
        {
            "student_skills": _student_skill_names(profile),
            "skill_gaps": _compute_skill_gaps(profile, db),
            "target_role": profile.target_role,
            "semester": profile.semester,
            "certifications": certs,
        },
        db=db,
        student_id=profile.id,
    )
    return [CertificationOut(**c) for c in agent_out["certifications"]]


# --- Exams & Skill Analysis ---
@router.get("/exams", response_model=List[ExamSummaryOut])
def list_exams(
    domain: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    query = db.query(MockExam)
    if domain and domain != "all":
        query = query.filter(MockExam.domain == domain)
    exams = query.all()

    attempts = (
        db.query(ExamAttempt)
        .filter(ExamAttempt.student_id == profile.id, ExamAttempt.completed_at.isnot(None))
        .order_by(ExamAttempt.completed_at.desc())
        .all()
    )
    latest_map: Dict[int, ExamAttempt] = {}
    for a in attempts:
        if a.exam_id not in latest_map:
            latest_map[a.exam_id] = a

    return [
        ExamSummaryOut(
            id=e.id,
            title=e.title,
            domain=e.domain,
            duration_minutes=e.duration_minutes,
            total_questions=e.total_questions,
            difficulty=e.difficulty,
            latest_score=latest_map[e.id].score if e.id in latest_map else None,
            latest_attempt_id=latest_map[e.id].id if e.id in latest_map else None,
        )
        for e in exams
    ]


@router.get("/exams/{exam_id}", response_model=ExamDetailOut)
def get_exam_detail(
    exam_id: int,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    exam = db.query(MockExam).filter(MockExam.id == exam_id).first()
    if not exam:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mock exam not found")
    questions = db.query(Question).filter(Question.exam_id == exam.id).order_by(Question.id.asc()).all()
    return ExamDetailOut(
        id=exam.id,
        title=exam.title,
        domain=exam.domain,
        duration_minutes=exam.duration_minutes,
        total_questions=len(questions),
        difficulty=exam.difficulty,
        questions=[
            QuestionOut(
                id=q.id,
                question_text=q.question_text,
                option_a=q.option_a,
                option_b=q.option_b,
                option_c=q.option_c,
                option_d=q.option_d,
                skill_tag=q.skill_tag,
            )
            for q in questions
        ],
    )


@router.post("/exams/{exam_id}/start", response_model=ExamStartResponse)
def start_exam(
    exam_id: int,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    exam = db.query(MockExam).filter(MockExam.id == exam_id).first()
    if not exam:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mock exam not found")

    attempt = ExamAttempt(student_id=profile.id, exam_id=exam.id)
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return ExamStartResponse(attempt_id=attempt.id, exam_id=exam.id, started_at=attempt.started_at)


@router.post("/exams/{exam_id}/submit", response_model=ExamReportOut)
def submit_exam(
    exam_id: int,
    payload: ExamSubmitRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    exam = db.query(MockExam).filter(MockExam.id == exam_id).first()
    if not exam:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mock exam not found")

    attempt = (
        db.query(ExamAttempt)
        .filter(
            ExamAttempt.id == payload.attempt_id,
            ExamAttempt.student_id == profile.id,
            ExamAttempt.exam_id == exam_id,
        )
        .first()
    )
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam attempt not found")

    questions = db.query(Question).filter(Question.exam_id == exam.id).order_by(Question.id.asc()).all()
    snap_map: Dict[str, Any] = {}
    try:
        snap_map = json.loads(attempt.paper_snapshot_json or "{}")
    except Exception:
        snap_map = {}

    q_dicts = []
    for q in questions:
        qm = snap_map.get(str(q.id), {})
        q_dicts.append(
            {
                "id": q.id,
                "question_text": q.question_text,
                "correct_option": q.correct_option,
                "correct_answer": qm.get("correct_answer", q.correct_option),
                "question_format": qm.get("question_format", "mcq"),
                "marks": qm.get("marks", 1),
                "correct_steps": qm.get("correct_steps", []),
                "correct_pairs": qm.get("correct_pairs", {}),
                "skill_tag": q.skill_tag,
                "explanation": q.explanation,
            }
        )
    answers_map = {a.question_id: a.selected_option for a in payload.answers}

    report = SkillAnalysisAgent().run(
        {
            "exam_title": exam.title,
            "domain": exam.domain,
            "target_role": profile.target_role,
            "semester": profile.semester,
            "questions": q_dicts,
            "answers": answers_map,
            "courses": [_serialize_course(c) for c in _visible_courses_query(db, current_user, profile).all()],
            "certifications": [_serialize_cert(c) for c in db.query(Certification).all()],
        },
        db=db,
        student_id=profile.id,
        user_id=current_user.id,
    )

    attempt.score = report["overall_score"]
    attempt.completed_at = datetime.now(timezone.utc)
    attempt.report_json = json.dumps(report)

    # Closed-loop mastery sync: update LearningPathMilestone and StudentSkill proficiency when passed
    if attempt.milestone_id and (attempt.score or 0) >= 70:
        ms = db.query(LearningPathMilestone).filter(LearningPathMilestone.id == attempt.milestone_id).first()
        if ms:
            ms.quiz_passed = True
            ms.quiz_score = attempt.score
            ms.is_completed = True
            ms.completed_at = ms.completed_at or datetime.now(timezone.utc)

    for sb in report.get("skill_breakdown", []):
        if float(sb.get("score") or 0) >= 70 and sb.get("skill"):
            sk_name = str(sb["skill"]).strip()
            sk = db.query(Skill).filter(Skill.name.ilike(sk_name)).first()
            if not sk:
                sk = Skill(name=sk_name[:100], category=exam.domain or "Technical")
                db.add(sk)
                db.flush()
            st_sk = (
                db.query(StudentSkill)
                .filter(StudentSkill.student_id == profile.id, StudentSkill.skill_id == sk.id)
                .first()
            )
            if not st_sk:
                db.add(StudentSkill(student_id=profile.id, skill_id=sk.id, proficiency=75, source="exam"))
            else:
                st_sk.proficiency = min(98, max(st_sk.proficiency, 70) + 5)

    db.commit()
    db.refresh(attempt)

    return ExamReportOut(
        attempt_id=attempt.id,
        exam_id=exam.id,
        exam_title=exam.title,
        domain=exam.domain,
        score=attempt.score or 0.0,
        completed_at=attempt.completed_at,
        report=report,
    )


@router.get("/exams/attempts/{attempt_id}/report", response_model=ExamReportOut)
def get_exam_report(
    attempt_id: int,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    attempt = (
        db.query(ExamAttempt)
        .filter(ExamAttempt.id == attempt_id, ExamAttempt.student_id == profile.id)
        .first()
    )
    if not attempt or not attempt.report_json:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam report not found")

    exam = attempt.exam
    return ExamReportOut(
        attempt_id=attempt.id,
        exam_id=attempt.exam_id,
        exam_title=exam.title if exam else "Mock Exam",
        domain=exam.domain if exam else "",
        score=attempt.score or 0.0,
        completed_at=attempt.completed_at,
        report=json.loads(attempt.report_json),
    )


# --- Resume Builder & ATS ---
def _get_or_create_resume(user: User, profile: StudentProfile, db: Session) -> Resume:
    resume = db.query(Resume).filter(Resume.student_id == profile.id).first()
    if resume is None:
        default_content = {
            "personal": {
                "full_name": user.full_name,
                "email": user.email,
                "phone": profile.phone or "",
                "location": "",
                "linkedin": "",
                "github": "",
                "summary": profile.bio or "",
            },
            "education": [
                {
                    "degree": f"{profile.degree} in {profile.branch}".strip(),
                    "institution": profile.college or "",
                    "year": str(profile.graduation_year),
                    "gpa": "",
                }
            ],
            "skills": _student_skill_names(profile),
            "projects": [],
            "certifications": [],
            "experience": [],
        }
        resume = Resume(
            student_id=profile.id,
            target_role=profile.target_role or "",
            content_json=json.dumps(default_content),
            ats_score=0,
            keywords_json=json.dumps({"matched": [], "missing": []}),
        )
        db.add(resume)
        db.commit()
        db.refresh(resume)
    return resume


@router.get("/resume", response_model=ResumeOut)
def get_resume(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    resume = _get_or_create_resume(current_user, profile, db)
    return ResumeOut(
        id=resume.id,
        target_role=resume.target_role,
        content=json.loads(resume.content_json),
        ats_score=resume.ats_score,
        keywords=json.loads(resume.keywords_json or "{}"),
        updated_at=resume.updated_at,
    )


def _gather_student_resume_context(user: User, profile: StudentProfile, db: Session) -> Dict[str, Any]:
    """Collect verified NEXORA skills, completed courses, milestones, and passed exams for resume AI grounding."""
    verified_skills = [
        {"skill": ss.skill.name, "proficiency": ss.proficiency, "source": ss.source}
        for ss in profile.skills
        if ss.skill is not None
    ]

    completed_milestones = (
        db.query(LearningPathMilestone)
        .join(StudentLearningPath, LearningPathMilestone.path_id == StudentLearningPath.id)
        .filter(
            StudentLearningPath.student_id == profile.id,
            LearningPathMilestone.is_completed.is_(True),
        )
        .limit(8)
        .all()
    )

    ai_course_rows = (
        db.query(Course)
        .join(AiCourseModule, AiCourseModule.course_id == Course.id)
        .join(AiCourseLesson, AiCourseLesson.module_id == AiCourseModule.id)
        .join(StudentCourseLessonProgress, StudentCourseLessonProgress.lesson_id == AiCourseLesson.id)
        .filter(
            StudentCourseLessonProgress.student_id == profile.id,
            StudentCourseLessonProgress.is_completed.is_(True),
        )
        .distinct()
        .limit(6)
        .all()
    )

    enrollments = (
        db.query(Course)
        .join(StudentCourseEnrollment, StudentCourseEnrollment.course_id == Course.id)
        .filter(StudentCourseEnrollment.student_id == profile.id)
        .limit(8)
        .all()
    )

    passed_exams = (
        db.query(ExamAttempt, MockExam)
        .join(MockExam, ExamAttempt.exam_id == MockExam.id)
        .filter(ExamAttempt.student_id == profile.id, ExamAttempt.score >= 60)
        .order_by(ExamAttempt.completed_at.desc())
        .limit(6)
        .all()
    )

    return {
        "academic": {
            "full_name": user.full_name,
            "degree": profile.degree,
            "branch": profile.branch,
            "semester": profile.semester,
            "graduation_year": profile.graduation_year,
            "college": profile.college,
        },
        "verified_skills": verified_skills,
        "completed_milestones": [
            {"title": m.title, "topics": json.loads(m.topics_json or "[]")[:4]} for m in completed_milestones
        ],
        "completed_ai_courses": [
            {"title": c.title, "domain": c.domain, "skills": c.skills_csv} for c in ai_course_rows
        ],
        "enrolled_courses": [
            {"title": c.title, "domain": c.domain, "skills": c.skills_csv} for c in enrollments
        ],
        "passed_exams": [
            {"title": ex.title, "domain": ex.domain, "score": att.score} for att, ex in passed_exams
        ],
    }


@router.put("/resume", response_model=ResumeOut)
def save_resume(
    payload: ResumeUpdateRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    resume = _get_or_create_resume(current_user, profile, db)

    content_dict = payload.content.model_dump()
    try:
        ats_result = ResumeAgent().run(
            {
                "resume_content": content_dict,
                "target_role": payload.target_role,
                "job_description": payload.job_description,
            },
            db=db,
            student_id=profile.id,
            user_id=current_user.id,
        )
    except AIQuotaExceededError:
        ats_result = evaluate_resume_ats_deterministic(
            content=content_dict,
            target_role=payload.target_role,
            job_description=payload.job_description,
        )
        ats_result["suggestions"] = ["Saved with instant rubric ATS scoring (daily AI coaching quota reached)."]

    resume.ats_score = ats_result["ats_score"]
    resume.keywords_json = json.dumps(
        {
            "matched": ats_result["matched_keywords"],
            "missing": ats_result["missing_keywords"],
            "suggestions": ats_result.get("suggestions", []),
            "breakdown": ats_result.get("breakdown", {}),
            "jd_match_score": ats_result.get("jd_match_score"),
            "missing_jd_keywords": ats_result.get("missing_jd_keywords", []),
        }
    )

    resume.target_role = payload.target_role
    resume.content_json = json.dumps(content_dict)
    resume.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(resume)

    return ResumeOut(
        id=resume.id,
        target_role=resume.target_role,
        content=content_dict,
        ats_score=resume.ats_score,
        keywords=json.loads(resume.keywords_json),
        updated_at=resume.updated_at,
    )


@router.post("/resume/ats-score")
def evaluate_ats_score(
    payload: ResumeAtsRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    try:
        return ResumeAgent().run(
            {
                "resume_content": payload.content.model_dump(),
                "target_role": payload.target_role,
                "job_description": payload.job_description,
            },
            db=db,
            student_id=profile.id,
            user_id=current_user.id,
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))


@router.post("/resume/ats-quick")
def quick_deterministic_ats_score(
    payload: ResumeAtsRequest,
    current_user: User = Depends(require_role(["student"])),
):
    """Zero-token instant deterministic ATS rubric score for live chip/copilot edits."""
    return evaluate_resume_ats_deterministic(
        content=payload.content.model_dump(),
        target_role=payload.target_role,
        job_description=payload.job_description,
    )


@router.post("/resume/ai-assist")
def ai_assist_resume(
    payload: ResumeAssistRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    if payload.mode == "tailor_jd" and len(payload.job_description.strip()) < 20:
        raise HTTPException(status_code=400, detail="Paste a job or internship description (at least 20 characters) to tailor.")
    if payload.mode == "enhance_item":
        if not payload.item or (not payload.item.title.strip() and not payload.item.description.strip()):
            raise HTTPException(status_code=400, detail="Provide project or experience details before enhancing with AI.")

    profile = _get_or_create_student_profile(current_user, db)
    nexora_ctx = _gather_student_resume_context(current_user, profile, db)

    try:
        out = ResumeAssistantAgent().run(
            {
                "mode": payload.mode,
                "target_role": payload.target_role,
                "resume_content": payload.content.model_dump(),
                "nexora_context": nexora_ctx,
                "job_description": payload.job_description.strip(),
                "instruction": payload.instruction.strip(),
                "item": payload.item.model_dump() if payload.item else None,
            },
            db=db,
            student_id=profile.id,
            user_id=current_user.id,
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))

    out["nexora_context_counts"] = {
        "skills": len(nexora_ctx["verified_skills"]),
        "milestones": len(nexora_ctx["completed_milestones"]),
        "ai_courses": len(nexora_ctx["completed_ai_courses"]),
        "passed_exams": len(nexora_ctx["passed_exams"]),
    }
    return out


@router.get("/resume/sync-skills")
def sync_nexora_skills_for_resume(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    """Zero-token utility returning verified NEXORA skills & course/exam skills ready to merge."""
    profile = _get_or_create_student_profile(current_user, db)
    ctx = _gather_student_resume_context(current_user, profile, db)
    pool: List[str] = [s["skill"] for s in ctx["verified_skills"]]
    for item in ctx["completed_ai_courses"] + ctx["enrolled_courses"]:
        for sk in str(item.get("skills") or "").split(","):
            sc = sk.strip()
            if sc and sc not in pool:
                pool.append(sc)
    return {
        "skills": pool,
        "context_counts": {
            "skills": len(ctx["verified_skills"]),
            "milestones": len(ctx["completed_milestones"]),
            "ai_courses": len(ctx["completed_ai_courses"]),
            "passed_exams": len(ctx["passed_exams"]),
        },
    }


@router.get("/resume/pdf")
def download_resume_pdf(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    resume = _get_or_create_resume(current_user, profile, db)
    content = json.loads(resume.content_json)
    pdf_bytes = generate_resume_pdf(resume.target_role, content)
    filename = f"NEXORA_Resume_{current_user.college_id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# --- Job Recommendations ---
@router.get("/jobs/recommendations", response_model=List[JobRecommendationOut])
def recommend_jobs(
    location: Optional[str] = Query(default=None),
    employment_type: Optional[str] = Query(default=None),
    min_match: int = Query(default=0, ge=0, le=100),
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    resume = db.query(Resume).filter(Resume.student_id == profile.id).first()
    resume_skills: List[str] = []
    if resume:
        try:
            resume_skills = json.loads(resume.content_json).get("skills", [])
        except Exception:
            resume_skills = []

    jobs_payload = [
        {
            "id": j.id,
            "title": j.title,
            "company": j.company,
            "location": j.location,
            "employment_type": j.employment_type,
            "salary_range": j.salary_range,
            "description": j.description,
            "required_skills": [s.strip() for s in j.required_skills_csv.split(",") if s.strip()],
            "apply_url": j.apply_url,
            "posted_at": j.posted_at,
        }
        for j in db.query(Job).all()
    ]

    agent_out = JobAgent().run(
        {
            "student_skills": _student_skill_names(profile),
            "resume_skills": resume_skills,
            "target_role": profile.target_role,
            "jobs": jobs_payload,
        },
        db=db,
        student_id=profile.id,
    )

    # Persist top recommendations snapshot
    db.query(JobRecommendation).filter(JobRecommendation.student_id == profile.id).delete()
    for item in agent_out["jobs"][:10]:
        db.add(
            JobRecommendation(
                student_id=profile.id,
                job_id=item["id"],
                match_score=float(item["match_score"]),
                missing_skills=", ".join(item["missing_skills"]),
            )
        )
    db.commit()

    interview_rows = (
        db.query(MockInterviewSession)
        .filter(MockInterviewSession.student_id == profile.id)
        .all()
    )
    comm_fit = (
        round(sum(r.overall_score for r in interview_rows) / len(interview_rows))
        if interview_rows
        else 55
    )

    jobs_by_id = {j.id: j for j in db.query(Job).all()}
    filtered = []
    for item in agent_out["jobs"]:
        if location and location != "all" and location.lower() not in item["location"].lower():
            continue
        if employment_type and employment_type != "all" and item["employment_type"].lower() != employment_type.lower():
            continue
        if item["match_score"] < min_match:
            continue
        job_row = jobs_by_id.get(item["id"])
        soft_skills = (
            [s.strip() for s in (job_row.soft_skills_csv or "").split(",") if s.strip()]
            if job_row and job_row.soft_skills_csv
            else ["STAR Behavioral Storytelling", "Technical Clarity", "Team Collaboration"]
        )
        try:
            hiring_rounds = json.loads(job_row.hiring_rounds_json) if job_row and job_row.hiring_rounds_json else []
        except Exception:
            hiring_rounds = []
        if not hiring_rounds:
            hiring_rounds = ["Aptitude & Coding", "Technical Interview", "HR / Behavioral"]
        filtered.append(
            JobRecommendationOut(
                **item,
                soft_skills=soft_skills,
                hiring_rounds=hiring_rounds,
                communication_fit_score=comm_fit,
            )
        )

    return filtered


# --- AI Mock Interview & Communication Coach ---
class InterviewQuestionRequest(BaseModel):
    target_role: str = ""
    round_type: str = "HR / Behavioral"


class InterviewEvaluateRequest(BaseModel):
    target_role: str = ""
    round_type: str = "HR / Behavioral"
    question: str
    answer_text: str = Field(..., min_length=10)


@router.get("/interviews")
def list_student_interviews(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    rows = (
        db.query(MockInterviewSession)
        .filter(MockInterviewSession.student_id == profile.id)
        .order_by(MockInterviewSession.created_at.desc())
        .limit(15)
        .all()
    )
    avg_score = round(sum(r.overall_score for r in rows) / len(rows)) if rows else 0
    sessions = []
    for r in rows:
        try:
            fb = json.loads(r.feedback_json or "{}")
        except Exception:
            fb = {}
        sessions.append(
            {
                "id": r.id,
                "target_role": r.target_role,
                "round_type": r.round_type,
                "question": r.question,
                "answer_text": r.answer_text,
                "clarity_score": r.clarity_score,
                "star_score": r.star_score,
                "confidence_score": r.confidence_score,
                "overall_score": r.overall_score,
                "strengths": fb.get("strengths", []),
                "improvements": fb.get("improvements", []),
                "sharper_version": fb.get("sharper_version", ""),
                "created_at": r.created_at.isoformat(),
            }
        )
    return {
        "average_score": avg_score,
        "sessions_count": len(rows),
        "sessions": sessions,
    }


@router.post("/interviews/question")
def generate_interview_question(
    payload: InterviewQuestionRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    role = (payload.target_role or profile.target_role or "Software Developer").strip()
    try:
        out = InterviewCoachAgent().run(
            {"action": "question", "target_role": role, "round_type": payload.round_type},
            db=db,
            student_id=profile.id,
            user_id=current_user.id,
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))
    return {"target_role": role, "round_type": payload.round_type, **out}


@router.post("/interviews/evaluate")
def evaluate_interview_answer(
    payload: InterviewEvaluateRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_student_profile(current_user, db)
    role = (payload.target_role or profile.target_role or "Software Developer").strip()
    try:
        out = InterviewCoachAgent().run(
            {
                "action": "evaluate",
                "target_role": role,
                "round_type": payload.round_type,
                "question": payload.question,
                "answer_text": payload.answer_text,
            },
            db=db,
            student_id=profile.id,
            user_id=current_user.id,
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))

    row = MockInterviewSession(
        student_id=profile.id,
        target_role=role,
        round_type=payload.round_type,
        question=payload.question,
        answer_text=payload.answer_text,
        clarity_score=int(out.get("clarity_score", 0)),
        star_score=int(out.get("star_score", 0)),
        confidence_score=int(out.get("confidence_score", 0)),
        overall_score=int(out.get("overall_score", 0)),
        feedback_json=json.dumps(
            {
                "strengths": out.get("strengths", []),
                "improvements": out.get("improvements", []),
                "sharper_version": out.get("sharper_version", ""),
            }
        ),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "target_role": role, "round_type": payload.round_type, **out}


# --- Dynamic Exam Generator (Non-Constant Questions) ---
from pydantic import BaseModel, Field


class DynamicExamRequest(BaseModel):
    domain: str = "Artificial Intelligence"
    topic_wish: str = ""
    difficulty: str = "Intermediate"
    num_questions: int = Field(default=5, ge=3, le=15)
    mode: str = "exam"
    milestone_id: Optional[int] = None


class LearningPathRequest(BaseModel):
    interested_domain: str = "Artificial Intelligence"
    custom_wish: str = ""
    target_role: str = ""
    weekly_hours: int = Field(default=10, ge=2, le=40)
    preferences: Optional[Dict[str, Any]] = None


@router.post("/exams/generate", response_model=ExamDetailOut)
def generate_dynamic_exam(
    payload: DynamicExamRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    """Generate a fresh, non-repeating interactive mock exam tailored to the student's wish."""
    profile = _get_or_create_student_profile(current_user, db)
    syllabus_ctx = _gather_faculty_syllabus_context(db, profile.semester, department_id=profile.department_id)
    syllabus_topics = [
        s.get("course_title", "")
        for s in (syllabus_ctx["current_syllabus"] + syllabus_ctx["upcoming_syllabus"])
        if payload.domain.lower() in (s.get("domain", "") + " " + s.get("course_title", "")).lower()
    ]

    prior_qs = (
        db.query(Question.question_text)
        .join(MockExam, Question.exam_id == MockExam.id)
        .join(ExamAttempt, ExamAttempt.exam_id == MockExam.id)
        .filter(ExamAttempt.student_id == profile.id, MockExam.domain == payload.domain)
        .order_by(Question.id.desc())
        .limit(20)
        .all()
    )
    seen_stems = [row[0] for row in prior_qs]

    try:
        generated = DynamicExamAgent().run(
            {
                "domain": payload.domain,
                "topic_wish": payload.topic_wish,
                "difficulty": payload.difficulty,
                "num_questions": payload.num_questions,
                "semester": profile.semester,
                "target_role": profile.target_role,
                "syllabus_topics": syllabus_topics,
                "seen_question_stems": seen_stems,
            },
            db=db,
            student_id=profile.id,
            user_id=current_user.id,
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))

    db.add(
        StudentInterestLog(
            student_id=profile.id,
            source_type="custom_exam",
            domain=payload.domain,
            topic_wish=payload.topic_wish or generated["exam_title"],
            target_role=profile.target_role or "",
            semester=profile.semester,
        )
    )

    exam = MockExam(
        title=generated["exam_title"],
        domain=generated["domain"],
        duration_minutes=max(10, len(generated["questions"]) * 3),
        total_questions=len(generated["questions"]),
        difficulty=generated["difficulty"],
        status="Active",
    )
    db.add(exam)
    db.flush()

    created_questions: List[Question] = []
    snapshot: Dict[str, Any] = {}
    for q in generated["questions"]:
        q_row = Question(
            exam_id=exam.id,
            question_text=q["question_text"],
            option_a=(q.get("option_a") or "A")[:300],
            option_b=(q.get("option_b") or "B")[:300],
            option_c=(q.get("option_c") or "C")[:300],
            option_d=(q.get("option_d") or "D")[:300],
            correct_option=(q.get("correct_option") or "A")[:1],
            skill_tag=(q.get("skill_tag") or payload.domain)[:80],
            difficulty=(q.get("difficulty") or payload.difficulty)[:30],
            status="Active",
            explanation=q.get("explanation") or "",
        )
        db.add(q_row)
        db.flush()
        created_questions.append(q_row)
        p_meta = dict(q.get("payload") or {})
        snapshot[str(q_row.id)] = {
            "question_text": q_row.question_text,
            "question_format": q.get("question_format") or "mcq",
            "section_name": q.get("section_name") or "Custom Assessment",
            "marks": int(q.get("marks") or 1),
            "code_snippet": p_meta.get("code_snippet", ""),
            "scrambled_steps": p_meta.get("scrambled_steps", []),
            "correct_steps": p_meta.get("correct_steps", []),
            "left_items": p_meta.get("left_items", []),
            "right_options": p_meta.get("right_options", []),
            "correct_pairs": p_meta.get("correct_pairs", {}),
            "hints": q.get("hints") or [],
            "correct_answer": q.get("correct_answer") or q_row.correct_option,
        }

    attempt_mode = payload.mode if payload.mode in {"exam", "practice"} else "exam"
    attempt = ExamAttempt(
        student_id=profile.id,
        exam_id=exam.id,
        mode=attempt_mode,
        milestone_id=payload.milestone_id,
        paper_snapshot_json=json.dumps(snapshot),
    )
    db.add(attempt)
    db.commit()
    db.refresh(exam)
    db.refresh(attempt)

    return ExamDetailOut(
        id=exam.id,
        title=exam.title,
        domain=exam.domain,
        duration_minutes=exam.duration_minutes,
        total_questions=len(created_questions),
        difficulty=exam.difficulty,
        attempt_id=attempt.id,
        mode=attempt_mode,
        questions=[
            QuestionOut(
                id=q.id,
                question_text=q.question_text,
                option_a=q.option_a,
                option_b=q.option_b,
                option_c=q.option_c,
                option_d=q.option_d,
                skill_tag=q.skill_tag,
                question_format=snapshot[str(q.id)]["question_format"],
                section_name=snapshot[str(q.id)]["section_name"],
                marks=snapshot[str(q.id)]["marks"],
                code_snippet=snapshot[str(q.id)]["code_snippet"],
                scrambled_steps=snapshot[str(q.id)]["scrambled_steps"],
                left_items=snapshot[str(q.id)]["left_items"],
                right_options=snapshot[str(q.id)]["right_options"],
                hints=snapshot[str(q.id)]["hints"],
            )
            for q in created_questions
        ],
    )


# --- Personalized Learning Path & Curriculum Bridge ---
@router.get("/syllabus-context")
def get_student_syllabus_context(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    """Return the active faculty/HOD uploaded syllabus subjects used for this student's department."""
    profile = _get_or_create_student_profile(current_user, db)
    ctx = _gather_faculty_syllabus_context(db, profile.semester, department_id=profile.department_id)
    return {
        "semester": profile.semester,
        "current_syllabus": [
            {
                "course_title": s["course_title"],
                "course_code": s.get("course_code", ""),
                "semester": s["semester"],
                "domain": s.get("domain", "General"),
            }
            for s in ctx["current_syllabus"]
        ],
        "upcoming_syllabus": [
            {
                "course_title": s["course_title"],
                "course_code": s.get("course_code", ""),
                "semester": s["semester"],
                "domain": s.get("domain", "General"),
            }
            for s in ctx["upcoming_syllabus"]
        ],
    }


@router.post("/learning-path")
def generate_learning_path(
    payload: LearningPathRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    """Build & persist a customizable learning path bridging current year, 2nd-year+ syllabus & curated resources."""
    from app.routes.student_interactive_routes import serialize_learning_path

    profile = _get_or_create_student_profile(current_user, db)
    syllabus_ctx = _gather_faculty_syllabus_context(db, profile.semester, department_id=profile.department_id)
    industry_trends = [
        {
            "title": req.title,
            "domain": req.domain,
            "required_skills": [s.strip() for s in req.required_skills_csv.split(",") if s.strip()],
            "evidence": req.evidence_text[:200],
        }
        for req in db.query(IndustryRequirement).all()
    ]
    courses = [_serialize_course(c) for c in _visible_courses_query(db, current_user, profile).all()]
    certs = [_serialize_cert(c) for c in db.query(Certification).all()]
    curated_resources = [
        {
            "id": r.id,
            "title": r.title,
            "resource_type": r.resource_type,
            "learning_style": r.learning_style,
            "domain": r.domain,
            "skill_tag": r.skill_tag,
            "url": r.url,
            "description": r.description,
            "is_verified": r.is_verified,
            "source_scope": r.source_scope,
            "department_id": r.department_id,
        }
        for r in db.query(LearningResource).filter(LearningResource.status == "Active").all()
    ]

    db.add(
        StudentInterestLog(
            student_id=profile.id,
            source_type="learning_path",
            domain=payload.interested_domain,
            topic_wish=payload.custom_wish or f"{payload.interested_domain} Learning Path",
            target_role=payload.target_role or profile.target_role or "",
            semester=profile.semester,
        )
    )
    db.commit()

    try:
        out = LearningPathAgent().run(
            {
                "semester": profile.semester,
                "branch": profile.branch,
                "department_id": profile.department_id,
                "target_role": payload.target_role or profile.target_role,
                "interested_domain": payload.interested_domain,
                "custom_wish": payload.custom_wish,
                "weekly_hours": payload.weekly_hours,
                "preferences": payload.preferences or {},
                "student_skills": _student_skill_names(profile),
                "current_syllabus": syllabus_ctx["current_syllabus"],
                "upcoming_syllabus": syllabus_ctx["upcoming_syllabus"],
                "industry_trends": industry_trends,
                "courses": courses,
                "certifications": certs,
                "curated_resources": curated_resources,
            },
            db=db,
            student_id=profile.id,
            user_id=current_user.id,
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))

    lp = StudentLearningPath(
        student_id=profile.id,
        path_title=out["path_title"][:220],
        interested_domain=payload.interested_domain,
        target_role=payload.target_role or profile.target_role or "",
        custom_wish=payload.custom_wish,
        weekly_hours=out["weekly_hours"],
        preferences_json=json.dumps(out.get("preferences") or {}),
        summary=out.get("summary", ""),
        syllabus_gap_analysis=out.get("syllabus_gap_analysis", ""),
        ahead_of_syllabus_topics_json=json.dumps(out.get("ahead_of_syllabus_topics", [])),
        study_schedule_tips_json=json.dumps(out.get("study_schedule_tips", [])),
        career_readiness_outcome=out.get("career_readiness_outcome", ""),
        student_year=out.get("student_year", 1),
        student_semester=out.get("student_semester", profile.semester),
    )
    db.add(lp)
    db.flush()
    for m in out.get("milestones", []):
        db.add(
            LearningPathMilestone(
                path_id=lp.id,
                phase_number=int(m.get("phase_number") or 1),
                week_range=m.get("week_range", ""),
                title=m.get("title", "Phase"),
                syllabus_bridge=m.get("syllabus_bridge", ""),
                industry_gap_filled=m.get("industry_gap_filled", ""),
                topics_json=json.dumps(m.get("topics", [])),
                recommended_courses_json=json.dumps(m.get("recommended_courses", [])),
                recommended_certs_json=json.dumps(m.get("recommended_certifications", [])),
                external_resources_json=json.dumps(m.get("external_resources", [])),
                mini_project=m.get("mini_project", ""),
                practice_exam_topic=m.get("practice_exam_topic", ""),
            )
        )
    db.commit()
    db.refresh(lp)
    return serialize_learning_path(lp)


@router.get("/learning-path/latest")
def get_latest_learning_path(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    """Return the student's most recently persisted learning path, if any."""
    from app.routes.student_interactive_routes import serialize_learning_path

    profile = _get_or_create_student_profile(current_user, db)
    lp = (
        db.query(StudentLearningPath)
        .filter(StudentLearningPath.student_id == profile.id)
        .order_by(StudentLearningPath.updated_at.desc())
        .first()
    )
    if lp:
        return {"learning_path": serialize_learning_path(lp)}

    log = (
        db.query(RecommendationLog)
        .filter(
            RecommendationLog.student_id == profile.id,
            RecommendationLog.agent_type == "learning_path_agent",
        )
        .order_by(RecommendationLog.created_at.desc())
        .first()
    )
    if not log:
        return {"learning_path": None}
    try:
        return {"learning_path": json.loads(log.output_json)}
    except Exception:
        return {"learning_path": None}
