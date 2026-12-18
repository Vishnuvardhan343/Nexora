import json
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.agents.interest_report_agent import StudentInterestReportAgent
from app.agents.session_planner_agent import SessionPlannerAgent
from app.agents.faculty_agents import (
    CurriculumGapAgent,
    DocumentProcessingAgent,
    FacultyInsightAgent,
    ImpactSimulationAgent,
    IndustryTrendAgent,
    RecommendationAgent,
    log_faculty_agent_run,
    normalize_parsed_units,
)
from app.auth.security import require_role
from app.database import get_db
from app.models.faculty_models import (
    AuditLog,
    CourseSkillMapping,
    CurriculumImpactSimulation,
    FacultyCourseAssignment,
    FacultyIntervention,
    FacultyProfile,
    FacultyReport,
    FacultyTrainingRequest,
    IndustryRequirement,
    ParsedSyllabus,
    Recommendation,
    RecommendationReview,
    SkillGapAnalysis,
    SkillGapItem,
    StudentInterestLog,
    StudentPerformanceSnapshot,
    SyllabusDocument,
)
from app.models.learning_models import ExamBlueprint, LearningResource
from app.models.models import Course, ExamAttempt, Skill, StudentProfile, User
from app.models.university_models import Department
from app.agents.base import AIQuotaExceededError
from app.agents.resource_curator_agent import check_url_verified
from app.services.course_builder_service import build_ai_course, prewarm_cohort_study_kit, serialize_ai_course
from app.services.faculty_pdf_service import generate_faculty_report_pdf
from app.services.rag_service import index_curated_resource, index_syllabus_document
from app.services.syllabus_bundle_service import (
    ingest_semester_syllabus_bundle,
    save_syllabus_file,
    serialize_syllabus_detail,
    serialize_syllabus_document,
    sync_semester_student_enrollments,
)

router = APIRouter(prefix="/api/faculty", tags=["Faculty"])

UPLOAD_DIR = os.path.join("uploads", "syllabus")


def _get_faculty_profile(user: User, db: Session) -> FacultyProfile:
    fp = db.query(FacultyProfile).filter(FacultyProfile.user_id == user.id).first()
    if not fp:
        fp = FacultyProfile(
            user_id=user.id,
            designation="Assistant Professor",
            department=user.department or "",
            college=user.institution or "",
        )
        db.add(fp)
        db.commit()
        db.refresh(fp)
    return fp


def _assigned_course_ids(fp: FacultyProfile, db: Session) -> List[int]:
    rows = db.query(FacultyCourseAssignment).filter(FacultyCourseAssignment.faculty_id == fp.id).all()
    return [r.course_id for r in rows]


def _assert_course_access(fp: FacultyProfile, course_id: int, db: Session) -> Course:
    assigned = _assigned_course_ids(fp, db)
    if course_id not in assigned:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: course is not assigned to your faculty profile.",
        )
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    return course


def _resolve_faculty_department(fp: FacultyProfile, user: User, db: Session) -> Optional[Department]:
    dept = None
    if fp.department_id:
        dept = db.query(Department).filter(Department.id == fp.department_id).first()
    if not dept and user.department_id:
        dept = db.query(Department).filter(Department.id == user.department_id).first()
    if not dept and (fp.department or user.department):
        dept_name = (fp.department or user.department or "").strip()
        dept = db.query(Department).filter(Department.name == dept_name).first()
    return dept


def _mentor_batches(fp: FacultyProfile, db: Session) -> List[Dict[str, Any]]:
    mentees = db.query(StudentProfile).filter(StudentProfile.mentor_faculty_id == fp.id).all()
    buckets: Dict[tuple, int] = {}
    for sp in mentees:
        key = (sp.semester or 1, (sp.section or "A").upper())
        buckets[key] = buckets.get(key, 0) + 1
    return [
        {"year": (sem + 1) // 2, "semester": sem, "section": sec, "student_count": cnt}
        for (sem, sec), cnt in sorted(buckets.items())
    ]


def _accessible_syllabus_docs_query(fp: FacultyProfile, user: User, db: Session):
    cids = _assigned_course_ids(fp, db)
    mentor_batches = _mentor_batches(fp, db)
    mentored_sems = [b["semester"] for b in mentor_batches]
    dept = _resolve_faculty_department(fp, user, db)
    dept_id = dept.id if dept else fp.department_id

    filters = [
        SyllabusDocument.faculty_id == fp.id,
        SyllabusDocument.uploaded_by_user_id == fp.user_id,
    ]
    if cids:
        if dept_id:
            filters.append(
                SyllabusDocument.course_id.in_(cids)
                & ((SyllabusDocument.department_id == dept_id) | (SyllabusDocument.department_id.is_(None)))
            )
        else:
            filters.append(SyllabusDocument.course_id.in_(cids))
    if mentored_sems and dept_id:
        filters.append((SyllabusDocument.department_id == dept_id) & SyllabusDocument.semester.in_(mentored_sems))

    return db.query(SyllabusDocument).filter(or_(*filters))


def _assert_syllabus_access(fp: FacultyProfile, user: User, doc: SyllabusDocument, db: Session) -> Course:
    cids = _assigned_course_ids(fp, db)
    mentor_batches = _mentor_batches(fp, db)
    mentored_sems = {b["semester"] for b in mentor_batches}
    dept = _resolve_faculty_department(fp, user, db)
    dept_id = dept.id if dept else fp.department_id

    allowed = (
        (doc.course_id in cids)
        or (doc.faculty_id == fp.id)
        or (doc.uploaded_by_user_id == fp.user_id)
        or (dept_id is not None and doc.department_id == dept_id and doc.semester in mentored_sems)
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: syllabus belongs to another course or mentor semester.",
        )
    course = db.query(Course).filter(Course.id == doc.course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    return course


def _audit(
    db: Session,
    user: User,
    action: str,
    entity_type: str,
    entity_id: Optional[int],
    prev_val: Any = None,
    new_val: Any = None,
) -> None:
    db.add(
        AuditLog(
            user_id=user.id,
            role=user.role,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            previous_value_json=json.dumps(prev_val, default=str) if prev_val is not None else None,
            new_value_json=json.dumps(new_val, default=str) if new_val is not None else None,
        )
    )


# --- Schemas ---
class FacultyProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    designation: Optional[str] = None
    phone: Optional[str] = None
    bio: Optional[str] = None
    college: Optional[str] = None
    department: Optional[str] = None


class ParsedSyllabusUpdate(BaseModel):
    course_title: str
    course_code: str
    credits: int
    outcomes: List[str]
    units: List[Dict[str, Any]]
    labs: List[str]
    references: List[str]
    assessment_structure: Dict[str, Any]


class GapAnalysisRunRequest(BaseModel):
    course_id: int
    syllabus_document_id: int
    academic_year: str = "2026-2027"
    semester: int = 6


class GapItemDecisionRequest(BaseModel):
    faculty_decision: str  # Accepted, Rejected, False Positive, Deferred, Pending
    faculty_note: Optional[str] = None


class RecommendationPatchRequest(BaseModel):
    title: Optional[str] = None
    proposed_change: Optional[str] = None
    priority: Optional[str] = None
    estimated_effort: Optional[str] = None
    due_date: Optional[str] = None


class RecommendationReviewRequest(BaseModel):
    action: str  # Accept, Reject, Modify, Request Revision
    comment: str = ""
    new_status: Optional[str] = None


class RecommendationForwardRequest(BaseModel):
    comment: str = "Reviewed and forwarded to management for Board of Studies approval."


class CourseSkillMappingCreate(BaseModel):
    course_id: int
    unit_or_topic: str
    skill_name: str
    skill_category: str = "Technical"


class CourseSkillMappingPatch(BaseModel):
    unit_or_topic: Optional[str] = None
    skill_name: Optional[str] = None
    verification_status: Optional[str] = None


class ImpactSimulationCreate(BaseModel):
    course_id: int
    recommendation_id: Optional[int] = None
    change_type: str
    change_description: str
    target_skill: Optional[str] = ""
    credits_impact: Optional[str] = "0 credits (within existing lab hours)"


class InterventionCreate(BaseModel):
    student_id: int
    course_id: int
    skill_name: Optional[str] = None
    intervention_type: str
    notes: str = ""
    due_date: Optional[str] = None


class InterventionPatch(BaseModel):
    status: Optional[str] = None
    notes: Optional[str] = None
    due_date: Optional[str] = None


class ReportGenerateRequest(BaseModel):
    report_type: str
    course_id: Optional[int] = None
    academic_year: str = "2026-2027"
    semester: int = 6


# --- 1. Faculty Overview ---
@router.get("/alerts-summary")
def get_faculty_alerts_summary(
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    pending_recs = (
        db.query(Recommendation)
        .filter(Recommendation.faculty_id == fp.id, Recommendation.status == "Pending")
        .count()
    )
    docs = _accessible_syllabus_docs_query(fp, current_user, db).all()
    unparsed_or_pending = sum(1 for d in docs if d.parsing_status != "Parsed")
    return {
        "pending_recommendations": pending_recs,
        "pending_syllabi": unparsed_or_pending,
        "total": pending_recs + unparsed_or_pending,
    }


@router.get("/dashboard")
def get_faculty_dashboard(
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    cids = _assigned_course_ids(fp, db)
    mentor_batches = _mentor_batches(fp, db)

    docs = _accessible_syllabus_docs_query(fp, current_user, db).order_by(SyllabusDocument.created_at.desc()).all()
    analyses = db.query(SkillGapAnalysis).filter(SkillGapAnalysis.faculty_id == fp.id).all()
    recs = db.query(Recommendation).filter(Recommendation.faculty_id == fp.id).order_by(Recommendation.created_at.desc()).all()
    snapshots = db.query(StudentPerformanceSnapshot).filter(StudentPerformanceSnapshot.course_id.in_(cids)).all() if cids else []

    gap_items = (
        db.query(SkillGapItem)
        .join(SkillGapAnalysis, SkillGapItem.analysis_id == SkillGapAnalysis.id)
        .filter(SkillGapAnalysis.faculty_id == fp.id)
        .all()
    )
    high_priority_gaps = [g for g in gap_items if g.severity in {"High", "Critical"} and g.faculty_decision != "Rejected"]

    pending_recs = [r for r in recs if r.status in {"Draft", "Under Faculty Review", "Needs Revision"}]
    avg_score = round(sum(s.average_score for s in snapshots) / len(snapshots), 1) if snapshots else 0.0
    at_risk_count = sum(1 for s in snapshots if s.pass_status == "At Risk" or s.average_score < 60)

    # Chart data: gaps by severity per course
    course_map = {c.id: c.title.split(":")[0] for c in db.query(Course).filter(Course.id.in_(cids)).all()} if cids else {}
    gaps_by_course: Dict[str, Dict[str, Any]] = {}
    for g in gap_items:
        an = next((a for a in analyses if a.id == g.analysis_id), None)
        cname = course_map.get(an.course_id, "Course") if an else "Course"
        if cname not in gaps_by_course:
            gaps_by_course[cname] = {"course": cname, "critical": 0, "high": 0, "medium": 0, "low": 0}
        sev_key = g.severity.lower()
        if sev_key in gaps_by_course[cname]:
            gaps_by_course[cname][sev_key] += 1

    audits = db.query(AuditLog).filter(AuditLog.user_id == current_user.id).order_by(AuditLog.created_at.desc()).limit(6).all()

    return {
        "faculty_name": current_user.full_name,
        "department": fp.department or current_user.department,
        "designation": fp.designation,
        "is_mentor": len(mentor_batches) > 0,
        "mentor_batches": mentor_batches,
        "kpis": {
            "assigned_courses": len(cids),
            "uploaded_syllabi": len(docs),
            "open_gap_analyses": len(analyses),
            "pending_recommendations": len(pending_recs),
            "students_assessed": len({s.student_id for s in snapshots}),
            "high_priority_gaps": len(high_priority_gaps),
        },
        "pending_reviews": [
            {
                "id": r.id,
                "course": course_map.get(r.course_id, "Course"),
                "title": r.title,
                "priority": r.priority,
                "status": r.status,
                "due_date": r.due_date or "2026-12-30",
            }
            for r in pending_recs[:6]
        ],
        "recent_uploads": [
            {
                "id": d.id,
                "file_name": d.file_name,
                "course": d.course.title if d.course else course_map.get(d.course_id, "Course"),
                "document_type": d.document_type,
                "parsing_status": d.parsing_status,
                "created_at": d.created_at.isoformat(),
            }
            for d in docs[:5]
        ],
        "top_skill_gaps_chart": list(gaps_by_course.values()),
        "student_snapshot": {
            "average_score": avg_score,
            "at_risk_count": at_risk_count,
            "total_snapshots": len(snapshots),
        },
        "recent_activity": [
            {
                "id": a.id,
                "action": a.action,
                "entity_type": a.entity_type,
                "created_at": a.created_at.isoformat(),
            }
            for a in audits
        ],
    }


# --- 2. Profile & Assigned Courses ---
@router.get("/profile")
def get_faculty_profile(
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    assignments = db.query(FacultyCourseAssignment).filter(FacultyCourseAssignment.faculty_id == fp.id).all()
    mentor_batches = _mentor_batches(fp, db)
    hod_user = db.query(User).filter(User.id == fp.hod_user_id).first() if fp.hod_user_id else None
    return {
        "full_name": current_user.full_name,
        "email": current_user.email,
        "college_id": current_user.college_id,
        "department": fp.department or current_user.department or "",
        "hod_name": hod_user.full_name if hod_user else None,
        "hod_email": hod_user.email if hod_user else None,
        "hod_college_id": hod_user.college_id if hod_user else None,
        "designation": fp.designation,
        "phone": fp.phone,
        "bio": fp.bio,
        "college": fp.college,
        "is_mentor": len(mentor_batches) > 0,
        "mentor_batches": mentor_batches,
        "assigned_courses": [
            {
                "course_id": a.course_id,
                "title": a.course.title if a.course else "",
                "section": a.section,
                "academic_year": a.academic_year,
                "semester": a.semester,
            }
            for a in assignments
        ],
    }


@router.get("/my-students")
def get_faculty_linked_students(
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    """Return both direct mentees and subject-enrolled students for this faculty member."""
    from app.models.models import StudentCourseEnrollment

    fp = _get_faculty_profile(current_user, db)
    mentees = db.query(StudentProfile).filter(StudentProfile.mentor_faculty_id == fp.id).all()

    assignments = db.query(FacultyCourseAssignment).filter(FacultyCourseAssignment.faculty_id == fp.id).all()
    subject_students: List[Dict[str, Any]] = []
    for a in assignments:
        enrolls = (
            db.query(StudentCourseEnrollment)
            .filter(
                StudentCourseEnrollment.course_id == a.course_id,
                StudentCourseEnrollment.section == a.section,
                StudentCourseEnrollment.semester == a.semester,
            )
            .all()
        )
        for e in enrolls:
            sp = e.student
            if sp and sp.user:
                subject_students.append(
                    {
                        "student_id": sp.id,
                        "full_name": sp.user.full_name,
                        "college_id": sp.user.college_id,
                        "email": sp.user.email,
                        "course_title": a.course.title if a.course else "",
                        "section": a.section,
                        "semester": a.semester,
                    }
                )

    return {
        "mentees": [
            {
                "student_id": sp.id,
                "full_name": sp.user.full_name,
                "college_id": sp.user.college_id,
                "email": sp.user.email,
                "semester": sp.semester,
                "section": sp.section or "A",
            }
            for sp in mentees
            if sp.user
        ],
        "subject_students": subject_students,
    }


@router.put("/profile")
def update_faculty_profile(
    payload: FacultyProfileUpdate,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    prev = {"full_name": current_user.full_name, "designation": fp.designation, "phone": fp.phone}

    if payload.full_name is not None and payload.full_name.strip():
        current_user.full_name = payload.full_name.strip()
    if payload.designation is not None:
        fp.designation = payload.designation.strip()
    if payload.phone is not None:
        fp.phone = payload.phone.strip()
    if payload.bio is not None:
        fp.bio = payload.bio.strip()
    if payload.college is not None:
        fp.college = payload.college.strip()
    if payload.department is not None:
        fp.department = payload.department.strip()
        current_user.department = payload.department.strip()

    _audit(db, current_user, "Updated Faculty Profile", "faculty_profile", fp.id, prev, payload.model_dump())
    db.commit()
    return get_faculty_profile(current_user=current_user, db=db)


@router.get("/courses")
def list_assigned_courses(
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    assignments = db.query(FacultyCourseAssignment).filter(FacultyCourseAssignment.faculty_id == fp.id).all()
    return [
        {
            "id": a.course_id,
            "title": a.course.title,
            "domain": a.course.domain,
            "level": a.course.level,
            "section": a.section,
            "academic_year": a.academic_year,
            "semester": a.semester,
        }
        for a in assignments
        if a.course
    ]


# --- 3. Syllabus & Documents ---
def _run_document_parse(doc: SyllabusDocument, course: Course, user: User, db: Session) -> ParsedSyllabus:
    agent_in = {
        "file_path": doc.file_path,
        "file_name": doc.file_name,
        "course_title": course.title,
        "course_code": course.title.split(":")[0].strip(),
        "credits": 4,
    }
    parsed_out = DocumentProcessingAgent().run(agent_in)
    log_faculty_agent_run(db, "document_processing_agent", user.id, agent_in, parsed_out)

    existing = db.query(ParsedSyllabus).filter(ParsedSyllabus.document_id == doc.id).first()
    if existing:
        existing.course_title = parsed_out["course_title"]
        existing.course_code = parsed_out["course_code"]
        existing.credits = parsed_out["credits"]
        existing.outcomes_json = json.dumps(parsed_out["outcomes"])
        existing.units_json = json.dumps(parsed_out["units"])
        existing.labs_json = json.dumps(parsed_out["labs"])
        existing.references_json = json.dumps(parsed_out["references"])
        existing.assessment_structure_json = json.dumps(parsed_out["assessment_structure"])
        existing.confidence_json = json.dumps(parsed_out["confidence"])
        ps = existing
    else:
        ps = ParsedSyllabus(
            document_id=doc.id,
            course_title=parsed_out["course_title"],
            course_code=parsed_out["course_code"],
            credits=parsed_out["credits"],
            outcomes_json=json.dumps(parsed_out["outcomes"]),
            units_json=json.dumps(parsed_out["units"]),
            labs_json=json.dumps(parsed_out["labs"]),
            references_json=json.dumps(parsed_out["references"]),
            assessment_structure_json=json.dumps(parsed_out["assessment_structure"]),
            confidence_json=json.dumps(parsed_out["confidence"]),
        )
        db.add(ps)

    doc.parsing_status = "Parsed"
    doc.parsing_error = None
    return ps


@router.post("/syllabus/semester-upload")
async def upload_semester_syllabus_bundle(
    semester: int = Form(...),
    academic_year: str = Form("2026-2027"),
    version_label: str = Form("v1.0"),
    notes: str = Form(""),
    file: UploadFile = File(...),
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    """Allow a Section Mentor or department faculty to upload one shared Semester syllabus for all Sections."""
    if semester < 1 or semester > 12:
        raise HTTPException(status_code=400, detail="Semester must be between 1 and 12.")
    fp = _get_faculty_profile(current_user, db)
    dept = _resolve_faculty_department(fp, current_user, db)
    if not dept:
        raise HTTPException(status_code=400, detail="Your faculty profile is not linked to a department.")

    mentor_batches = _mentor_batches(fp, db)
    cids = _assigned_course_ids(fp, db)
    if not mentor_batches and not cids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only assigned Section Mentors or Subject In-Charges in this department can upload semester syllabi.",
        )

    content = await file.read()
    dest_path = save_syllabus_file(content, file.filename or f"sem{semester}_syllabus.pdf")
    role_label = "mentor" if mentor_batches else "faculty"
    try:
        res = ingest_semester_syllabus_bundle(
            db=db,
            uploader=current_user,
            faculty_profile=fp,
            dept=dept,
            semester=semester,
            academic_year=academic_year,
            file_name=file.filename or os.path.basename(dest_path),
            file_path=dest_path,
            version_label=version_label,
            notes=notes,
            auto_confirm=False,
            uploader_role_label=role_label,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Semester syllabus extraction failed: {exc}")

    sync_semester_student_enrollments(db, dept.id, semester)
    return res


@router.post("/syllabus/upload")
async def upload_syllabus(
    course_id: int = Form(...),
    academic_year: str = Form("2026-2027"),
    semester: int = Form(6),
    section: str = Form("ALL"),
    document_type: str = Form("Syllabus"),
    version_label: str = Form("v1.0"),
    notes: str = Form(""),
    file: UploadFile = File(...),
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    mentor_batches = _mentor_batches(fp, db)
    dept = _resolve_faculty_department(fp, current_user, db)
    dept_id = dept.id if dept else fp.department_id

    cids = _assigned_course_ids(fp, db)
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    if course_id not in cids:
        if not (mentor_batches and (course.department_id is None or course.department_id == dept_id)):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: course is not assigned to your faculty profile.",
            )

    clean_section = (section or "ALL").strip().upper() or "ALL"
    content = await file.read()
    dest_path = save_syllabus_file(content, file.filename or "syllabus.pdf")

    # Archive duplicate active doc only for the same (course, dept, semester, section, version)
    dup_q = db.query(SyllabusDocument).filter(
        SyllabusDocument.course_id == course_id,
        SyllabusDocument.semester == semester,
        SyllabusDocument.section == clean_section,
        SyllabusDocument.version_label == version_label,
        SyllabusDocument.is_active.is_(True),
    )
    if dept_id:
        dup_q = dup_q.filter((SyllabusDocument.department_id == dept_id) | (SyllabusDocument.department_id.is_(None)))
    dup = dup_q.first()
    warning = None
    if dup:
        dup.is_active = False
        warning = f"Previous active version '{version_label}' ({clean_section}) was archived automatically."

    doc = SyllabusDocument(
        course_id=course_id,
        faculty_id=fp.id,
        department_id=dept_id,
        uploaded_by_user_id=current_user.id,
        uploaded_by_name=current_user.full_name,
        uploaded_by_role="mentor" if mentor_batches and course_id not in cids else "faculty",
        document_type=document_type,
        file_name=file.filename or os.path.basename(dest_path),
        file_path=dest_path,
        version_label=version_label,
        academic_year=academic_year,
        semester=semester,
        section=clean_section,
        parsing_status="Processing",
        notes=notes,
        is_active=True,
    )
    db.add(doc)
    db.flush()

    _run_document_parse(doc, course, current_user, db)
    _audit(db, current_user, "Uploaded Syllabus Document", "syllabus_document", doc.id, None, {"file_name": doc.file_name, "version": version_label, "section": clean_section})
    db.commit()
    db.refresh(doc)

    return {"id": doc.id, "file_name": doc.file_name, "parsing_status": doc.parsing_status, "warning": warning}


@router.get("/syllabus")
def list_syllabus_documents(
    course_id: Optional[int] = Query(default=None),
    semester: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    query = _accessible_syllabus_docs_query(fp, current_user, db)
    if course_id:
        query = query.filter(SyllabusDocument.course_id == course_id)
    if semester:
        query = query.filter(SyllabusDocument.semester == semester)
    docs = query.order_by(SyllabusDocument.created_at.desc()).all()
    return [serialize_syllabus_document(d) for d in docs]


@router.get("/syllabus/{document_id}")
def get_syllabus_detail(
    document_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    doc = db.query(SyllabusDocument).filter(SyllabusDocument.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    course = _assert_syllabus_access(fp, current_user, doc, db)

    if not doc.parsed_syllabus:
        _run_document_parse(doc, course, current_user, db)
        db.commit()
        db.refresh(doc)

    return serialize_syllabus_detail(doc)


@router.put("/syllabus/{document_id}")
def update_parsed_syllabus(
    document_id: int,
    payload: ParsedSyllabusUpdate,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    doc = db.query(SyllabusDocument).filter(SyllabusDocument.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    _assert_syllabus_access(fp, current_user, doc, db)

    ps = doc.parsed_syllabus
    if not ps:
        raise HTTPException(status_code=400, detail="Document has not been parsed yet")

    ps.course_title = payload.course_title
    ps.course_code = payload.course_code
    ps.credits = payload.credits
    ps.outcomes_json = json.dumps(payload.outcomes)
    ps.units_json = json.dumps(normalize_parsed_units(payload.units))
    ps.labs_json = json.dumps(payload.labs)
    ps.references_json = json.dumps(payload.references)
    ps.assessment_structure_json = json.dumps(payload.assessment_structure)

    _audit(db, current_user, "Edited Parsed Syllabus", "parsed_syllabus", ps.id, None, {"course_code": payload.course_code})
    db.commit()
    return {"status": "saved", "document_id": document_id}


@router.post("/syllabus/{document_id}/reprocess")
def reprocess_syllabus(
    document_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    doc = db.query(SyllabusDocument).filter(SyllabusDocument.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    course = _assert_syllabus_access(fp, current_user, doc, db)

    _run_document_parse(doc, course, current_user, db)
    _audit(db, current_user, "Reprocessed Syllabus Document", "syllabus_document", doc.id)
    db.commit()
    return {"status": "reprocessed", "parsing_status": doc.parsing_status}


@router.post("/syllabus/{document_id}/confirm")
def confirm_parsed_syllabus(
    document_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    doc = db.query(SyllabusDocument).filter(SyllabusDocument.id == document_id).first()
    if not doc or not doc.parsed_syllabus:
        raise HTTPException(status_code=404, detail="Parsed syllabus not found")
    _assert_syllabus_access(fp, current_user, doc, db)

    doc.parsed_syllabus.confirmed_by = current_user.id
    doc.parsed_syllabus.confirmed_at = datetime.now(timezone.utc)
    _audit(db, current_user, "Confirmed Parsed Syllabus", "parsed_syllabus", doc.parsed_syllabus.id)
    db.commit()
    try:
        index_syllabus_document(db, doc)
    except Exception:
        pass
    return {"status": "confirmed", "confirmed_at": doc.parsed_syllabus.confirmed_at.isoformat()}


@router.delete("/syllabus/{document_id}")
def archive_syllabus(
    document_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    doc = db.query(SyllabusDocument).filter(SyllabusDocument.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    _assert_syllabus_access(fp, current_user, doc, db)

    doc.is_active = False
    _audit(db, current_user, "Archived Syllabus Document", "syllabus_document", doc.id)
    db.commit()
    return {"status": "archived"}


# --- 4. Gap Analysis ---
@router.post("/gap-analysis/run")
def run_gap_analysis(
    payload: GapAnalysisRunRequest,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    course = _assert_course_access(fp, payload.course_id, db)

    doc = db.query(SyllabusDocument).filter(SyllabusDocument.id == payload.syllabus_document_id, SyllabusDocument.course_id == course.id).first()
    if not doc or not doc.parsed_syllabus or not doc.parsed_syllabus.confirmed_at:
        raise HTTPException(
            status_code=400,
            detail="Gap analysis can only run after a syllabus document is parsed and confirmed.",
        )

    ps = doc.parsed_syllabus
    mappings = db.query(CourseSkillMapping).filter(CourseSkillMapping.course_id == course.id).all()
    mapped_skills = [m.skill.name for m in mappings if m.skill]
    reqs = db.query(IndustryRequirement).all()

    agent_in = {
        "course_title": course.title,
        "parsed_syllabus": {
            "outcomes": json.loads(ps.outcomes_json or "[]"),
            "units": json.loads(ps.units_json or "[]"),
            "labs": json.loads(ps.labs_json or "[]"),
        },
        "mapped_skills": mapped_skills,
        "industry_requirements": [
            {
                "title": r.title,
                "source_name": r.source_name,
                "required_skills": [s.strip() for s in r.required_skills_csv.split(",") if s.strip()],
            }
            for r in reqs
        ],
    }
    agent_out = CurriculumGapAgent().run(agent_in)
    log_faculty_agent_run(db, "curriculum_gap_agent", current_user.id, {"course_id": course.id}, agent_out)

    items = agent_out["gap_items"]
    summary = {
        "total_gaps": len(items),
        "critical": sum(1 for i in items if i["severity"] == "Critical"),
        "high": sum(1 for i in items if i["severity"] == "High"),
        "medium": sum(1 for i in items if i["severity"] == "Medium"),
        "low": sum(1 for i in items if i["severity"] == "Low"),
        "coverage_score": max(35, 100 - len(items) * 6),
    }

    analysis = SkillGapAnalysis(
        course_id=course.id,
        syllabus_document_id=doc.id,
        faculty_id=fp.id,
        academic_year=payload.academic_year,
        semester=payload.semester,
        status="Completed",
        summary_json=json.dumps(summary),
        completed_at=datetime.now(timezone.utc),
    )
    db.add(analysis)
    db.flush()

    for g in items:
        sk = db.query(Skill).filter(Skill.name.ilike(g["skill_name"])).first()
        if not sk:
            sk = Skill(name=g["skill_name"], category="Technical")
            db.add(sk)
            db.flush()
        db.add(
            SkillGapItem(
                analysis_id=analysis.id,
                skill_id=sk.id,
                gap_type=g["gap_type"],
                severity=g["severity"],
                confidence_score=g["confidence_score"],
                evidence_source=g["evidence_source"],
                current_coverage=g["current_coverage"],
                expected_coverage=g["expected_coverage"],
                recommended_action_type=g["recommended_action_type"],
                faculty_decision="Pending",
            )
        )

    _audit(db, current_user, "Ran Curriculum Gap Analysis", "skill_gap_analysis", analysis.id, None, summary)
    db.commit()
    return {"analysis_id": analysis.id, "summary": summary}


@router.get("/gap-analysis")
def list_gap_analyses(
    course_id: Optional[int] = Query(default=None),
    academic_year: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    cids = _assigned_course_ids(fp, db)
    query = db.query(SkillGapAnalysis).filter(SkillGapAnalysis.course_id.in_(cids))
    if course_id:
        query = query.filter(SkillGapAnalysis.course_id == course_id)
    if academic_year and academic_year != "all":
        query = query.filter(SkillGapAnalysis.academic_year == academic_year)

    analyses = query.order_by(SkillGapAnalysis.created_at.desc()).all()
    return [
        {
            "id": a.id,
            "course_id": a.course_id,
            "course_title": a.course.title if a.course else "",
            "academic_year": a.academic_year,
            "semester": a.semester,
            "status": a.status,
            "summary": json.loads(a.summary_json or "{}"),
            "created_at": a.created_at.isoformat(),
        }
        for a in analyses
    ]


@router.get("/gap-analysis/{analysis_id}")
def get_gap_analysis_detail(
    analysis_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    analysis = db.query(SkillGapAnalysis).filter(SkillGapAnalysis.id == analysis_id).first()
    if not analysis:
        raise HTTPException(status_code=404, detail="Gap analysis not found")
    _assert_course_access(fp, analysis.course_id, db)

    return {
        "id": analysis.id,
        "course_id": analysis.course_id,
        "course_title": analysis.course.title if analysis.course else "",
        "academic_year": analysis.academic_year,
        "semester": analysis.semester,
        "status": analysis.status,
        "summary": json.loads(analysis.summary_json or "{}"),
        "created_at": analysis.created_at.isoformat(),
        "items": [
            {
                "id": it.id,
                "skill_name": it.skill.name if it.skill else "",
                "gap_type": it.gap_type,
                "severity": it.severity,
                "confidence_score": it.confidence_score,
                "evidence_source": it.evidence_source,
                "current_coverage": it.current_coverage,
                "expected_coverage": it.expected_coverage,
                "recommended_action_type": it.recommended_action_type,
                "faculty_decision": it.faculty_decision,
                "faculty_note": it.faculty_note,
            }
            for it in analysis.items
        ],
    }


@router.patch("/gap-analysis/items/{item_id}")
def update_gap_item_decision(
    item_id: int,
    payload: GapItemDecisionRequest,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    item = db.query(SkillGapItem).filter(SkillGapItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Gap item not found")
    _assert_course_access(fp, item.analysis.course_id, db)

    prev = {"decision": item.faculty_decision, "note": item.faculty_note}
    item.faculty_decision = payload.faculty_decision
    if payload.faculty_note is not None:
        item.faculty_note = payload.faculty_note

    # If accepted, generate a draft Recommendation via RecommendationAgent
    created_rec_id = None
    if payload.faculty_decision == "Accepted":
        course_title = item.analysis.course.title if item.analysis.course else "Course"
        rec_in = {
            "course_title": course_title,
            "gap_item": {
                "skill_name": item.skill.name if item.skill else "Skill",
                "gap_type": item.gap_type,
                "severity": item.severity,
                "confidence_score": item.confidence_score,
                "current_coverage": item.current_coverage,
                "expected_coverage": item.expected_coverage,
                "recommended_action_type": item.recommended_action_type,
            },
        }
        rec_out = RecommendationAgent().run(rec_in)
        log_faculty_agent_run(db, "recommendation_agent", current_user.id, rec_in, rec_out)

        rec = Recommendation(
            course_id=item.analysis.course_id,
            analysis_id=item.analysis_id,
            faculty_id=fp.id,
            title=rec_out["title"],
            recommendation_type=rec_out["recommendation_type"],
            priority=rec_out["priority"],
            problem_statement=rec_out["problem_statement"],
            proposed_change=rec_out["proposed_change"],
            evidence_json=json.dumps({"source": item.evidence_source}),
            estimated_effort=rec_out["estimated_effort"],
            impact_summary=rec_out["impact_summary"],
            ai_confidence=rec_out["ai_confidence"],
            status="Under Faculty Review",
            assigned_reviewer_id=current_user.id,
        )
        db.add(rec)
        db.flush()
        created_rec_id = rec.id

    _audit(db, current_user, f"Gap Item Decision: {payload.faculty_decision}", "skill_gap_item", item.id, prev, payload.model_dump())
    db.commit()
    return {"status": "updated", "created_recommendation_id": created_rec_id}


# --- 5. Recommendations ---
@router.get("/recommendations")
def list_recommendations(
    status_filter: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    cids = _assigned_course_ids(fp, db)
    query = db.query(Recommendation).filter(Recommendation.course_id.in_(cids))
    if status_filter and status_filter != "all":
        query = query.filter(Recommendation.status == status_filter)
    recs = query.order_by(Recommendation.updated_at.desc()).all()

    return [
        {
            "id": r.id,
            "course_id": r.course_id,
            "course_title": r.course.title if r.course else "",
            "title": r.title,
            "recommendation_type": r.recommendation_type,
            "priority": r.priority,
            "status": r.status,
            "ai_confidence": r.ai_confidence,
            "assigned_reviewer": current_user.full_name,
            "due_date": r.due_date,
            "created_at": r.created_at.isoformat(),
        }
        for r in recs
    ]


@router.get("/recommendations/{recommendation_id}")
def get_recommendation_detail(
    recommendation_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    r = db.query(Recommendation).filter(Recommendation.id == recommendation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Recommendation not found")
    _assert_course_access(fp, r.course_id, db)

    return {
        "id": r.id,
        "course_id": r.course_id,
        "course_title": r.course.title if r.course else "",
        "title": r.title,
        "recommendation_type": r.recommendation_type,
        "priority": r.priority,
        "problem_statement": r.problem_statement,
        "proposed_change": r.proposed_change,
        "evidence": json.loads(r.evidence_json or "{}"),
        "estimated_effort": r.estimated_effort,
        "impact_summary": r.impact_summary,
        "ai_confidence": r.ai_confidence,
        "status": r.status,
        "due_date": r.due_date,
        "created_at": r.created_at.isoformat(),
        "reviews": [
            {
                "id": rev.id,
                "reviewer_name": rev.reviewer.full_name if rev.reviewer else current_user.full_name,
                "action": rev.action,
                "comment": rev.comment,
                "previous_status": rev.previous_status,
                "new_status": rev.new_status,
                "created_at": rev.created_at.isoformat(),
            }
            for rev in r.reviews
        ],
    }


@router.patch("/recommendations/{recommendation_id}")
def edit_recommendation(
    recommendation_id: int,
    payload: RecommendationPatchRequest,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    r = db.query(Recommendation).filter(Recommendation.id == recommendation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Recommendation not found")
    _assert_course_access(fp, r.course_id, db)

    if payload.title is not None:
        r.title = payload.title
    if payload.proposed_change is not None:
        r.proposed_change = payload.proposed_change
    if payload.priority is not None:
        r.priority = payload.priority
    if payload.estimated_effort is not None:
        r.estimated_effort = payload.estimated_effort
    if payload.due_date is not None:
        r.due_date = payload.due_date

    _audit(db, current_user, "Modified Recommendation", "recommendation", r.id, None, payload.model_dump())
    db.commit()
    return {"status": "updated"}


@router.post("/recommendations/{recommendation_id}/review")
def review_recommendation(
    recommendation_id: int,
    payload: RecommendationReviewRequest,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    r = db.query(Recommendation).filter(Recommendation.id == recommendation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Recommendation not found")
    _assert_course_access(fp, r.course_id, db)

    # Faculty cannot set final management statuses
    forbidden = {"Management Approved", "Management Rejected"}
    target_status = payload.new_status
    if target_status in forbidden:
        raise HTTPException(
            status_code=403,
            detail="Faculty cannot finalize management approval or rejection.",
        )

    if not target_status:
        action_map = {
            "Accept": "Under Faculty Review",
            "Request Revision": "Needs Revision",
            "Reject": "Needs Revision",
            "Modify": "Under Faculty Review",
        }
        target_status = action_map.get(payload.action, "Under Faculty Review")

    prev_status = r.status
    r.status = target_status
    db.add(
        RecommendationReview(
            recommendation_id=r.id,
            reviewer_id=current_user.id,
            action=payload.action,
            comment=payload.comment,
            previous_status=prev_status,
            new_status=target_status,
        )
    )
    _audit(db, current_user, f"Recommendation Review: {payload.action}", "recommendation", r.id, {"status": prev_status}, {"status": target_status})
    db.commit()
    return {"status": target_status}


# --- 6. Course-Skill Mapping ---
@router.get("/course-skill-mappings")
def list_course_skill_mappings(
    course_id: Optional[int] = Query(default=None),
    verification_status: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    cids = _assigned_course_ids(fp, db)
    query = db.query(CourseSkillMapping).filter(CourseSkillMapping.course_id.in_(cids))
    if course_id:
        _assert_course_access(fp, course_id, db)
        query = query.filter(CourseSkillMapping.course_id == course_id)
    if verification_status and verification_status != "all":
        query = query.filter(CourseSkillMapping.verification_status == verification_status)

    rows = query.order_by(CourseSkillMapping.updated_at.desc()).all()
    return [
        {
            "id": m.id,
            "course_id": m.course_id,
            "course_title": m.course.title if m.course else "",
            "unit_or_topic": m.unit_or_topic,
            "skill_name": m.skill.name if m.skill else "",
            "skill_category": m.skill.category if m.skill else "Technical",
            "mapping_source": m.mapping_source,
            "confidence_score": m.confidence_score,
            "verification_status": m.verification_status,
            "updated_at": m.updated_at.isoformat(),
        }
        for m in rows
    ]


@router.post("/course-skill-mappings")
def create_course_skill_mapping(
    payload: CourseSkillMappingCreate,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    _assert_course_access(fp, payload.course_id, db)

    sk = db.query(Skill).filter(Skill.name.ilike(payload.skill_name.strip())).first()
    if not sk:
        sk = Skill(name=payload.skill_name.strip(), category=payload.skill_category)
        db.add(sk)
        db.flush()

    m = CourseSkillMapping(
        course_id=payload.course_id,
        unit_or_topic=payload.unit_or_topic.strip(),
        skill_id=sk.id,
        mapping_source="Faculty",
        confidence_score=1.0,
        verification_status="Verified",
        verified_by=current_user.id,
        verified_at=datetime.now(timezone.utc),
    )
    db.add(m)
    db.flush()
    _audit(db, current_user, "Added Course-Skill Mapping", "course_skill_mapping", m.id, None, payload.model_dump())
    db.commit()
    return {"id": m.id, "verification_status": m.verification_status}


@router.patch("/course-skill-mappings/{mapping_id}")
def update_course_skill_mapping(
    mapping_id: int,
    payload: CourseSkillMappingPatch,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    m = db.query(CourseSkillMapping).filter(CourseSkillMapping.id == mapping_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Mapping not found")
    _assert_course_access(fp, m.course_id, db)

    if payload.unit_or_topic is not None:
        m.unit_or_topic = payload.unit_or_topic
    if payload.skill_name is not None:
        sk = db.query(Skill).filter(Skill.name.ilike(payload.skill_name.strip())).first()
        if not sk:
            sk = Skill(name=payload.skill_name.strip(), category="Technical")
            db.add(sk)
            db.flush()
        m.skill_id = sk.id
    if payload.verification_status is not None:
        m.verification_status = payload.verification_status
        if payload.verification_status == "Verified":
            m.verified_by = current_user.id
            m.verified_at = datetime.now(timezone.utc)

    _audit(db, current_user, "Updated Course-Skill Mapping", "course_skill_mapping", m.id, None, payload.model_dump())
    db.commit()
    return {"status": "updated"}


@router.post("/course-skill-mappings/{mapping_id}/verify")
def verify_course_skill_mapping(
    mapping_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    m = db.query(CourseSkillMapping).filter(CourseSkillMapping.id == mapping_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Mapping not found")
    _assert_course_access(fp, m.course_id, db)

    m.verification_status = "Verified"
    m.verified_by = current_user.id
    m.verified_at = datetime.now(timezone.utc)
    _audit(db, current_user, "Verified Course-Skill Mapping", "course_skill_mapping", m.id)
    db.commit()
    return {"status": "Verified"}


@router.delete("/course-skill-mappings/{mapping_id}")
def delete_course_skill_mapping(
    mapping_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    m = db.query(CourseSkillMapping).filter(CourseSkillMapping.id == mapping_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Mapping not found")
    _assert_course_access(fp, m.course_id, db)

    _audit(db, current_user, "Deleted Course-Skill Mapping", "course_skill_mapping", m.id)
    db.delete(m)
    db.commit()
    return {"status": "deleted"}


# --- 7. Curriculum Impact Simulation ---
@router.post("/impact-simulations")
def run_impact_simulation(
    payload: ImpactSimulationCreate,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    _assert_course_access(fp, payload.course_id, db)

    mappings = db.query(CourseSkillMapping).filter(CourseSkillMapping.course_id == payload.course_id).all()
    current_skills = list({m.skill.name for m in mappings if m.skill})

    latest_analysis = (
        db.query(SkillGapAnalysis)
        .filter(SkillGapAnalysis.course_id == payload.course_id)
        .order_by(SkillGapAnalysis.created_at.desc())
        .first()
    )
    missing_skills = (
        [it.skill.name for it in latest_analysis.items if it.skill and it.gap_type == "Missing"]
        if latest_analysis
        else []
    )

    sim_in = {
        "current_skills": current_skills,
        "missing_skills": missing_skills,
        "change_type": payload.change_type,
        "target_skill": payload.target_skill or "",
        "credits_impact": payload.credits_impact or "0 credits",
    }
    sim_out = ImpactSimulationAgent().run(sim_in)
    log_faculty_agent_run(db, "impact_simulation_agent", current_user.id, sim_in, sim_out)

    sim = CurriculumImpactSimulation(
        course_id=payload.course_id,
        faculty_id=fp.id,
        recommendation_id=payload.recommendation_id,
        change_type=payload.change_type,
        change_description=payload.change_description,
        before_coverage_json=json.dumps(sim_out["before_coverage"]),
        after_coverage_json=json.dumps(sim_out["after_coverage"]),
        remaining_gaps_json=json.dumps(sim_out["remaining_gaps"]),
    )
    db.add(sim)
    db.flush()
    _audit(db, current_user, "Ran Curriculum Impact Simulation", "curriculum_impact_simulation", sim.id)
    db.commit()
    return {
        "id": sim.id,
        "is_simulation": True,
        "before_coverage": sim_out["before_coverage"],
        "after_coverage": sim_out["after_coverage"],
        "remaining_gaps": sim_out["remaining_gaps"],
        "note": sim_out["note"],
    }


@router.get("/impact-simulations")
def list_impact_simulations(
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    sims = db.query(CurriculumImpactSimulation).filter(CurriculumImpactSimulation.faculty_id == fp.id).order_by(CurriculumImpactSimulation.created_at.desc()).all()
    return [
        {
            "id": s.id,
            "course_id": s.course_id,
            "course_title": s.course.title if s.course else "",
            "change_type": s.change_type,
            "change_description": s.change_description,
            "before_coverage": json.loads(s.before_coverage_json or "{}"),
            "after_coverage": json.loads(s.after_coverage_json or "{}"),
            "remaining_gaps": json.loads(s.remaining_gaps_json or "[]"),
            "created_at": s.created_at.isoformat(),
        }
        for s in sims
    ]


@router.get("/impact-simulations/{simulation_id}")
def get_impact_simulation(
    simulation_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    s = db.query(CurriculumImpactSimulation).filter(CurriculumImpactSimulation.id == simulation_id, CurriculumImpactSimulation.faculty_id == fp.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Simulation not found")
    return {
        "id": s.id,
        "course_id": s.course_id,
        "change_type": s.change_type,
        "change_description": s.change_description,
        "before_coverage": json.loads(s.before_coverage_json or "{}"),
        "after_coverage": json.loads(s.after_coverage_json or "{}"),
        "remaining_gaps": json.loads(s.remaining_gaps_json or "[]"),
    }


# --- 8. Student Performance & Interventions ---
@router.get("/performance/overview")
def get_performance_overview(
    course_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    cids = _assigned_course_ids(fp, db)
    if course_id:
        _assert_course_access(fp, course_id, db)
        target_cids = [course_id]
    else:
        target_cids = cids

    snapshots = db.query(StudentPerformanceSnapshot).filter(StudentPerformanceSnapshot.course_id.in_(target_cids)).all() if target_cids else []
    snap_dicts = [
        {
            "student_id": s.student_id,
            "student_name": s.student.user.full_name if s.student and s.student.user else f"Student #{s.student_id}",
            "college_id": s.student.user.college_id if s.student and s.student.user else "",
            "course_id": s.course_id,
            "course_title": s.course.title if s.course else "",
            "average_score": s.average_score,
            "pass_status": s.pass_status,
            "weakest_skill": s.weakest_skill.name if s.weakest_skill else "N/A",
            "strongest_skill": s.strongest_skill.name if s.strongest_skill else "N/A",
            "last_assessed_at": s.last_assessed_at.isoformat(),
        }
        for s in snapshots
    ]

    insight = FacultyInsightAgent().run({"snapshots": snap_dicts})
    log_faculty_agent_run(db, "faculty_insight_agent", current_user.id, {"course_ids": target_cids}, insight)

    interventions = db.query(FacultyIntervention).filter(FacultyIntervention.faculty_id == fp.id).order_by(FacultyIntervention.created_at.desc()).all()

    return {
        "kpis": {
            "enrolled_students": len({s["student_id"] for s in snap_dicts}),
            "assessed_students": len({s["student_id"] for s in snap_dicts}),
            "average_score": insight["average_score"],
            "pass_rate": insight["pass_rate"],
            "at_risk_students": insight["at_risk_count"],
            "top_weak_skill": insight.get("top_weak_skill", "None"),
        },
        "insight_summary": insight["summary"],
        "students": snap_dicts,
        "interventions": [
            {
                "id": iv.id,
                "student_id": iv.student_id,
                "student_name": iv.student.user.full_name if iv.student and iv.student.user else "",
                "course_id": iv.course_id,
                "course_title": iv.course.title if iv.course else "",
                "skill_name": iv.skill.name if iv.skill else "",
                "intervention_type": iv.intervention_type,
                "notes": iv.notes,
                "status": iv.status,
                "due_date": iv.due_date,
            }
            for iv in interventions
        ],
    }


@router.get("/performance/courses/{course_id}")
def get_course_performance(course_id: int, current_user: User = Depends(require_role(["faculty"])), db: Session = Depends(get_db)):
    return get_performance_overview(course_id=course_id, current_user=current_user, db=db)


@router.get("/performance/students/{student_id}")
def get_student_performance_detail(student_id: int, current_user: User = Depends(require_role(["faculty"])), db: Session = Depends(get_db)):
    fp = _get_faculty_profile(current_user, db)
    cids = _assigned_course_ids(fp, db)
    snaps = db.query(StudentPerformanceSnapshot).filter(StudentPerformanceSnapshot.student_id == student_id, StudentPerformanceSnapshot.course_id.in_(cids)).all()
    if not snaps:
        raise HTTPException(status_code=403, detail="Student is not in your assigned courses.")
    return [{"course": s.course.title if s.course else "", "average_score": s.average_score, "pass_status": s.pass_status} for s in snaps]


@router.get("/performance/skills")
def get_performance_skills(current_user: User = Depends(require_role(["faculty"])), db: Session = Depends(get_db)):
    fp = _get_faculty_profile(current_user, db)
    cids = _assigned_course_ids(fp, db)
    snaps = db.query(StudentPerformanceSnapshot).filter(StudentPerformanceSnapshot.course_id.in_(cids)).all()
    buckets: Dict[str, List[float]] = {}
    for s in snaps:
        if s.weakest_skill:
            buckets.setdefault(s.weakest_skill.name, []).append(max(35.0, s.average_score - 12))
        if s.strongest_skill:
            buckets.setdefault(s.strongest_skill.name, []).append(min(95.0, s.average_score + 10))
    return [{"skill": k, "average": round(sum(v) / len(v), 1)} for k, v in buckets.items()]


@router.get("/performance/questions")
def get_performance_questions(current_user: User = Depends(require_role(["faculty"])), db: Session = Depends(get_db)):
    """Aggregate real frequently missed concepts from completed student exam reports."""
    attempts = db.query(ExamAttempt).filter(ExamAttempt.completed_at.isnot(None)).all()
    concept_stats: Dict[str, Dict[str, Any]] = {}
    for att in attempts:
        try:
            rep = json.loads(att.report_json or "{}")
            for qr in rep.get("question_review", []):
                tag = qr.get("skill_tag", "General")
                stat = concept_stats.setdefault(tag, {"total": 0, "missed": 0})
                stat["total"] += 1
                if not qr.get("is_correct", True):
                    stat["missed"] += 1
        except Exception:
            continue
    results = []
    for tag, st in concept_stats.items():
        if st["total"] > 0 and st["missed"] > 0:
            miss_rate = round((st["missed"] / st["total"]) * 100)
            results.append(
                {
                    "concept": f"{tag} Assessment Questions",
                    "skill_tag": tag,
                    "miss_rate": miss_rate,
                    "difficulty": "High" if miss_rate >= 50 else "Medium",
                }
            )
    results.sort(key=lambda r: r["miss_rate"], reverse=True)
    return results[:10]


@router.post("/interventions")
def create_intervention(
    payload: InterventionCreate,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    _assert_course_access(fp, payload.course_id, db)

    sk_id = None
    if payload.skill_name:
        sk = db.query(Skill).filter(Skill.name.ilike(payload.skill_name.strip())).first()
        if sk:
            sk_id = sk.id

    iv = FacultyIntervention(
        faculty_id=fp.id,
        student_id=payload.student_id,
        course_id=payload.course_id,
        skill_id=sk_id,
        intervention_type=payload.intervention_type,
        notes=payload.notes,
        status="Open",
        due_date=payload.due_date,
    )
    db.add(iv)
    db.flush()
    _audit(db, current_user, "Created Student Intervention", "faculty_intervention", iv.id, None, payload.model_dump())
    db.commit()
    return {"id": iv.id, "status": iv.status}


@router.patch("/interventions/{intervention_id}")
def update_intervention(
    intervention_id: int,
    payload: InterventionPatch,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    iv = db.query(FacultyIntervention).filter(FacultyIntervention.id == intervention_id, FacultyIntervention.faculty_id == fp.id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Intervention not found")

    if payload.status is not None:
        iv.status = payload.status
    if payload.notes is not None:
        iv.notes = payload.notes
    if payload.due_date is not None:
        iv.due_date = payload.due_date

    _audit(db, current_user, "Updated Student Intervention", "faculty_intervention", iv.id, None, payload.model_dump())
    db.commit()
    return {"status": "updated"}


# --- 9. Industry Trends ---
@router.get("/industry-trends")
def get_industry_trends(
    domain: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    cids = _assigned_course_ids(fp, db)
    mappings = db.query(CourseSkillMapping).filter(CourseSkillMapping.course_id.in_(cids), CourseSkillMapping.verification_status == "Verified").all()
    covered_skills = [m.skill.name for m in mappings if m.skill]

    query = db.query(IndustryRequirement)
    if domain and domain != "all":
        query = query.filter(IndustryRequirement.domain == domain)
    reqs = query.all()

    agent_in = {
        "covered_skills": covered_skills,
        "requirements": [
            {
                "domain": r.domain,
                "source_type": r.source_type,
                "source_name": r.source_name,
                "source_url": r.source_url,
                "published_date": r.published_date,
                "evidence_text": r.evidence_text,
                "required_skills": [s.strip() for s in r.required_skills_csv.split(",") if s.strip()],
            }
            for r in reqs
        ],
    }
    out = IndustryTrendAgent().run(agent_in)
    log_faculty_agent_run(db, "industry_trend_agent", current_user.id, {"domain": domain or "all"}, {"total": out["total"]})
    return out["trends"]


# --- 10. Reports & Audit Logs ---
@router.post("/reports/generate")
def generate_report(
    payload: ReportGenerateRequest,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    cids = _assigned_course_ids(fp, db)
    if payload.course_id:
        _assert_course_access(fp, payload.course_id, db)

    headers: List[str] = []
    rows: List[List[str]] = []
    summary: List[str] = []

    if payload.report_type == "Curriculum Gap Analysis Report":
        items = (
            db.query(SkillGapItem)
            .join(SkillGapAnalysis, SkillGapItem.analysis_id == SkillGapAnalysis.id)
            .filter(SkillGapAnalysis.faculty_id == fp.id)
            .all()
        )
        headers = ["Skill", "Gap Type", "Severity", "Action", "Decision"]
        rows = [[i.skill.name if i.skill else "", i.gap_type, i.severity, i.recommended_action_type, i.faculty_decision] for i in items]
        summary = [f"Total identified gap items: {len(items)}", f"Critical/High severity items: {sum(1 for i in items if i.severity in {'Critical', 'High'})}"]
    elif payload.report_type == "Recommendation Review Summary":
        recs = db.query(Recommendation).filter(Recommendation.course_id.in_(cids)).all()
        headers = ["Title", "Type", "Priority", "Status", "Effort"]
        rows = [[r.title[:45], r.recommendation_type, r.priority, r.status, r.estimated_effort] for r in recs]
        summary = [f"Total recommendations: {len(recs)}", f"Forwarded to management: {sum(1 for r in recs if r.status == 'Forwarded to Management')}"]
    elif payload.report_type == "Course-Skill Coverage Report":
        maps = db.query(CourseSkillMapping).filter(CourseSkillMapping.course_id.in_(cids)).all()
        headers = ["Unit / Topic", "Skill", "Source", "Confidence", "Status"]
        rows = [[m.unit_or_topic[:35], m.skill.name if m.skill else "", m.mapping_source, f"{round(m.confidence_score*100)}%", m.verification_status] for m in maps]
        summary = [f"Total mapped topics: {len(maps)}", f"Verified mappings: {sum(1 for m in maps if m.verification_status == 'Verified')}"]
    else:
        snaps = db.query(StudentPerformanceSnapshot).filter(StudentPerformanceSnapshot.course_id.in_(cids)).all()
        headers = ["Student", "Course", "Avg Score", "Status", "Weakest Skill"]
        rows = [[s.student.user.full_name if s.student and s.student.user else "", s.course.title.split(":")[0] if s.course else "", f"{s.average_score}%", s.pass_status, s.weakest_skill.name if s.weakest_skill else ""] for s in snaps]
        summary = [f"Total assessed snapshots: {len(snaps)}", f"At-risk records: {sum(1 for s in snaps if s.pass_status == 'At Risk')}"]

    rep = FacultyReport(
        faculty_id=fp.id,
        report_type=payload.report_type,
        title=f"{payload.report_type} ({payload.academic_year})",
        course_id=payload.course_id,
        academic_year=payload.academic_year,
        semester=payload.semester,
        payload_json=json.dumps({"headers": headers, "rows": rows, "summary": summary}),
    )
    db.add(rep)
    db.flush()
    _audit(db, current_user, "Generated Faculty Report", "faculty_report", rep.id, None, {"report_type": payload.report_type})
    db.commit()
    return {"id": rep.id, "title": rep.title, "headers": headers, "rows": rows, "summary": summary}


@router.get("/reports")
def list_reports(current_user: User = Depends(require_role(["faculty"])), db: Session = Depends(get_db)):
    fp = _get_faculty_profile(current_user, db)
    reps = db.query(FacultyReport).filter(FacultyReport.faculty_id == fp.id).order_by(FacultyReport.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "report_type": r.report_type,
            "title": r.title,
            "academic_year": r.academic_year,
            "semester": r.semester,
            "created_at": r.created_at.isoformat(),
        }
        for r in reps
    ]


@router.get("/reports/{report_id}/download")
def download_report_pdf(report_id: int, current_user: User = Depends(require_role(["faculty"])), db: Session = Depends(get_db)):
    fp = _get_faculty_profile(current_user, db)
    r = db.query(FacultyReport).filter(FacultyReport.id == report_id, FacultyReport.faculty_id == fp.id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Report not found")
    data = json.loads(r.payload_json or "{}")
    pdf_bytes = generate_faculty_report_pdf(
        title=r.title,
        report_type=r.report_type,
        faculty_name=current_user.full_name,
        department=fp.department or current_user.department or "CSE",
        academic_year=r.academic_year,
        generated_at=r.created_at.strftime("%Y-%m-%d %H:%M UTC"),
        summary_points=data.get("summary", []),
        headers=data.get("headers", []),
        rows=data.get("rows", []),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="NEXORA_Faculty_Report_{r.id}.pdf"'},
    )


@router.get("/audit-logs")
def list_audit_logs(current_user: User = Depends(require_role(["faculty"])), db: Session = Depends(get_db)):
    logs = db.query(AuditLog).filter(AuditLog.user_id == current_user.id).order_by(AuditLog.created_at.desc()).limit(50).all()
    return [
        {
            "id": l.id,
            "action": l.action,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "created_at": l.created_at.isoformat(),
        }
        for l in logs
    ]


# --- 11. Student Interest Demand Analytics & Session/Training Requests ---
class SessionDraftRequest(BaseModel):
    topic: str
    domain: str
    request_type: str = "Conduct Student Session"
    student_demand_count: int = 0
    target_audience: str = "Year 1 & Year 2 Students"
    faculty_note: str = ""


class TrainingRequestCreate(BaseModel):
    request_type: str
    title: str
    domain: str
    target_audience: str = "All Semesters"
    student_demand_count: int = 0
    agenda: List[Dict[str, Any]] = []
    required_resources: str = ""
    preferred_dates: str = ""
    justification: str


@router.get("/student-interests")
def get_faculty_student_interests(
    semester: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    """Analyze student learning wishes, custom exam topics, and readiness to help faculty plan sessions."""
    fp = _get_faculty_profile(current_user, db)
    query = db.query(StudentInterestLog)
    if semester:
        query = query.filter(StudentInterestLog.semester == semester)
    logs = query.order_by(StudentInterestLog.created_at.desc()).limit(100).all()

    interest_payload = [
        {
            "student_id": l.student_id,
            "source_type": l.source_type,
            "domain": l.domain,
            "topic_wish": l.topic_wish,
            "target_role": l.target_role,
            "semester": l.semester,
        }
        for l in logs
    ]

    # Raw domain counts for bar chart
    domain_counts: Dict[str, int] = {}
    for l in logs:
        domain_counts[l.domain] = domain_counts.get(l.domain, 0) + 1
    domain_breakdown = [
        {"domain": k, "count": v}
        for k, v in sorted(domain_counts.items(), key=lambda x: x[1], reverse=True)
    ]

    # Average exam score by domain
    attempts = db.query(ExamAttempt).filter(ExamAttempt.completed_at.isnot(None)).all()
    score_buckets: Dict[str, List[float]] = {}
    for a in attempts:
        if a.exam and a.score is not None:
            score_buckets.setdefault(a.exam.domain, []).append(float(a.score))
    avg_by_domain = {d: round(sum(vals) / len(vals), 1) for d, vals in score_buckets.items() if vals}

    syllabus_topics = [c.title for c in db.query(Course).filter(Course.source_type == "syllabus").all()]

    report = StudentInterestReportAgent().run(
        {
            "department": fp.department or current_user.department or "Department",
            "interest_logs": interest_payload,
            "syllabus_topics": syllabus_topics,
            "avg_exam_scores_by_domain": avg_by_domain,
        }
    )
    log_faculty_agent_run(db, "student_interest_report_agent", current_user.id, {"count": len(logs)}, report)

    doubt_logs = [l for l in logs if l.source_type == "doubt"]
    doubt_buckets: Dict[tuple, int] = {}
    for dl in doubt_logs:
        key = (dl.domain or "General", (dl.topic_wish or "General Topic").strip(), dl.semester or 1)
        doubt_buckets[key] = doubt_buckets.get(key, 0) + 1
    doubt_heatmap = [
        {"domain": dom, "topic": top, "semester": sem, "doubt_count": cnt}
        for (dom, top, sem), cnt in sorted(doubt_buckets.items(), key=lambda x: x[1], reverse=True)
    ]

    return {
        "department": fp.department or current_user.department,
        "domain_breakdown": domain_breakdown,
        "doubt_heatmap": doubt_heatmap,
        "raw_wishes": interest_payload[:30],
        "report": report,
    }


@router.post("/training-requests/draft")
def draft_training_or_session_request(
    payload: SessionDraftRequest,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    """Use SessionPlannerAgent to draft a student workshop/session or faculty training request."""
    plan = SessionPlannerAgent().run(payload.model_dump())
    log_faculty_agent_run(db, "session_planner_agent", current_user.id, payload.model_dump(), plan)
    return plan


@router.post("/training-requests")
def submit_training_request(
    payload: TrainingRequestCreate,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    """Submit a Faculty Training (FDP) or Student Session/Workshop request for HOD & University approval."""
    fp = _get_faculty_profile(current_user, db)
    dept = db.query(Department).filter(Department.name.ilike(f"%{fp.department or ''}%")).first()
    req = FacultyTrainingRequest(
        faculty_id=fp.id,
        department_id=dept.id if dept else getattr(current_user, "department_id", None),
        request_type=payload.request_type,
        title=payload.title.strip(),
        domain=payload.domain.strip(),
        target_audience=payload.target_audience.strip(),
        student_demand_count=payload.student_demand_count,
        agenda_json=json.dumps(payload.agenda),
        required_resources=payload.required_resources.strip(),
        preferred_dates=payload.preferred_dates.strip(),
        justification=payload.justification.strip(),
        status="Pending",
    )
    db.add(req)
    db.flush()
    _audit(db, current_user, f"Submitted Training/Session Request: {req.title}", "faculty_training_request", req.id)
    db.commit()
    db.refresh(req)
    return {"id": req.id, "status": req.status, "title": req.title}


@router.get("/training-requests")
def list_faculty_training_requests(
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    """List the faculty member's submitted training and student session requests."""
    fp = _get_faculty_profile(current_user, db)
    reqs = (
        db.query(FacultyTrainingRequest)
        .filter(FacultyTrainingRequest.faculty_id == fp.id)
        .order_by(FacultyTrainingRequest.created_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "request_type": r.request_type,
            "title": r.title,
            "domain": r.domain,
            "target_audience": r.target_audience,
            "student_demand_count": r.student_demand_count,
            "agenda": json.loads(r.agenda_json or "[]"),
            "required_resources": r.required_resources,
            "preferred_dates": r.preferred_dates,
            "justification": r.justification,
            "status": r.status,
            "review_comment": r.review_comment,
            "created_at": r.created_at.isoformat(),
        }
        for r in reqs
    ]


# --- 12. Faculty Unit Resource Pinning & Reusable Exam Pattern Blueprints ---
class FacultyResourceCreate(BaseModel):
    course_id: Optional[int] = None
    unit_title: str = ""
    title: str
    url: str
    resource_type: str = "Documentation"
    learning_style: str = "Hands-on"
    domain: str = "Artificial Intelligence"
    skill_tag: str = ""
    level: str = "Beginner"
    description: str = ""


class FacultyBlueprintCreate(BaseModel):
    title: str
    domain: str = "Artificial Intelligence"
    course_id: Optional[int] = None
    duration_minutes: int = 20
    description: str = ""
    sections: List[Dict[str, Any]] = []


@router.get("/resources")
def list_faculty_pinned_resources(
    course_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    dept = _resolve_faculty_department(fp, current_user, db)
    q = db.query(LearningResource).filter(LearningResource.status == "Active")
    if course_id:
        q = q.filter(LearningResource.course_id == course_id)
    elif dept:
        q = q.filter((LearningResource.department_id == dept.id) | (LearningResource.owner_user_id == current_user.id))
    rows = q.order_by(LearningResource.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "title": r.title,
            "url": r.url,
            "resource_type": r.resource_type,
            "learning_style": r.learning_style,
            "domain": r.domain,
            "skill_tag": r.skill_tag,
            "course_id": r.course_id,
            "unit_title": r.unit_title,
            "is_verified": r.is_verified,
            "source_scope": r.source_scope,
            "upvotes": r.upvotes,
        }
        for r in rows
    ]


@router.post("/resources")
def pin_faculty_resource(
    payload: FacultyResourceCreate,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    dept = _resolve_faculty_department(fp, current_user, db)
    url = payload.url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        raise HTTPException(status_code=400, detail="Valid http/https URL required.")
    r = LearningResource(
        title=payload.title.strip(),
        url=url,
        resource_type=payload.resource_type,
        learning_style=payload.learning_style,
        domain=payload.domain,
        skill_tag=payload.skill_tag.strip(),
        level=payload.level,
        description=payload.description.strip(),
        is_verified=check_url_verified(url),
        source_scope="faculty",
        owner_user_id=current_user.id,
        course_id=payload.course_id,
        department_id=dept.id if dept else fp.department_id,
        unit_title=payload.unit_title.strip(),
    )
    db.add(r)
    db.flush()
    _audit(db, current_user, "Pinned Faculty Learning Resource", "learning_resource", r.id)
    db.commit()
    try:
        index_curated_resource(db, r)
    except Exception:
        pass
    return {"id": r.id, "is_verified": r.is_verified}


@router.delete("/resources/{resource_id}")
def delete_faculty_resource(
    resource_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    r = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if not r or r.owner_user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Pinned resource not found or not owned by you.")
    r.status = "Archived"
    db.commit()
    return {"status": "archived"}


@router.get("/exam-blueprints")
def list_faculty_blueprints(
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    dept = _resolve_faculty_department(fp, current_user, db)
    dept_id = dept.id if dept else fp.department_id
    bps = (
        db.query(ExamBlueprint)
        .filter(
            ExamBlueprint.is_active.is_(True),
            (ExamBlueprint.department_id == dept_id) | (ExamBlueprint.department_id.is_(None)),
        )
        .order_by(ExamBlueprint.created_at.desc())
        .all()
    )
    return [
        {
            "id": bp.id,
            "title": bp.title,
            "domain": bp.domain,
            "course_id": bp.course_id,
            "duration_minutes": bp.duration_minutes,
            "description": bp.description,
            "sections": json.loads(bp.pattern_spec_json or "[]"),
        }
        for bp in bps
    ]


@router.post("/exam-blueprints")
def create_faculty_blueprint(
    payload: FacultyBlueprintCreate,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    dept = _resolve_faculty_department(fp, current_user, db)
    sections = payload.sections or [
        {"section_name": "Part A: Conceptual Recall", "question_count": 4, "difficulty": "Beginner", "question_format": "mcq", "marks_per_question": 1, "topic_hint": payload.title},
        {"section_name": "Part B: Applied Code Trace", "question_count": 2, "difficulty": "Intermediate", "question_format": "code_trace", "marks_per_question": 2, "topic_hint": payload.title},
    ]
    bp = ExamBlueprint(
        title=payload.title.strip(),
        domain=payload.domain.strip(),
        department_id=dept.id if dept else fp.department_id,
        course_id=payload.course_id,
        created_by_user_id=current_user.id,
        duration_minutes=max(10, payload.duration_minutes),
        description=payload.description.strip() or f"Varying-question pattern aligned to {payload.title.strip()}",
        pattern_spec_json=json.dumps(sections),
    )
    db.add(bp)
    db.flush()
    _audit(db, current_user, "Created Exam Pattern Blueprint", "exam_blueprint", bp.id)
    db.commit()
    return {"id": bp.id, "title": bp.title}


# --- 7. AI Bridge Course Builder & Controlled Pre-Warm Study Kit ---
class FacultyBridgeCourseBuildRequest(BaseModel):
    topic_wish: str = Field(..., min_length=3, max_length=250)
    domain: str = "Artificial Intelligence"
    level: str = "Intermediate"
    learning_style: str = "Hands-on"
    num_modules: int = Field(default=4, ge=3, le=5)
    semester: Optional[int] = None
    syllabus_gaps: str = ""
    publish_now: bool = True


class FacultyPublishCourseRequest(BaseModel):
    is_published: bool = True


@router.get("/ai-courses")
def list_faculty_ai_courses(
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    dept = _resolve_faculty_department(fp, current_user, db)
    dept_id = dept.id if dept else fp.department_id
    q = db.query(Course).filter(Course.source_type == "ai_built")
    if dept_id:
        q = q.filter((Course.department_id == dept_id) | (Course.created_by_user_id == current_user.id))
    else:
        q = q.filter(Course.created_by_user_id == current_user.id)
    return [serialize_ai_course(db, c) for c in q.order_by(Course.id.desc()).all()]


@router.post("/ai-courses/build-from-gap")
def build_faculty_bridge_course(
    payload: FacultyBridgeCourseBuildRequest,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    dept = _resolve_faculty_department(fp, current_user, db)
    dept_id = dept.id if dept else fp.department_id
    dept_name = dept.name if dept else (fp.department or current_user.department or "Engineering Department")
    try:
        dto = build_ai_course(
            db,
            creator=current_user,
            topic_wish=payload.topic_wish.strip(),
            domain=payload.domain.strip(),
            level=payload.level.strip(),
            learning_style=payload.learning_style.strip(),
            num_modules=payload.num_modules,
            dept_id=dept_id,
            department_name=dept_name,
            semester=payload.semester,
            is_published=payload.publish_now,
            syllabus_gaps=payload.syllabus_gaps.strip(),
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))
    _audit(db, current_user, f"Built AI Bridge Course: {dto['title']}", "course", dto["id"])
    db.commit()
    return dto


@router.patch("/ai-courses/{course_id}/publish")
def toggle_faculty_ai_course_publish(
    course_id: int,
    payload: FacultyPublishCourseRequest,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    dept = _resolve_faculty_department(fp, current_user, db)
    dept_id = dept.id if dept else fp.department_id
    course = db.query(Course).filter(Course.id == course_id, Course.source_type == "ai_built").first()
    if not course:
        raise HTTPException(status_code=404, detail="AI Built Course not found.")
    if course.created_by_user_id != current_user.id and (dept_id is None or course.department_id != dept_id):
        raise HTTPException(status_code=403, detail="Not authorized to manage this AI course.")
    course.is_published = bool(payload.is_published)
    _audit(db, current_user, f"{'Published' if course.is_published else 'Unpublished'} AI Bridge Course", "course", course.id)
    db.commit()
    return serialize_ai_course(db, course)


@router.post("/courses/{course_id}/prewarm")
def faculty_prewarm_course_study_kit(
    course_id: int,
    current_user: User = Depends(require_role(["faculty"])),
    db: Session = Depends(get_db),
):
    fp = _get_faculty_profile(current_user, db)
    dept = _resolve_faculty_department(fp, current_user, db)
    dept_id = dept.id if dept else fp.department_id
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found.")
    assigned_ids = _assigned_course_ids(fp, db)
    if course.id not in assigned_ids and course.created_by_user_id != current_user.id and (dept_id is None or course.department_id != dept_id):
        raise HTTPException(status_code=403, detail="Course is not assigned to your faculty profile or department.")
    try:
        res = prewarm_cohort_study_kit(db, current_user, dept_id=dept_id, course_id=course_id)
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    _audit(db, current_user, f"Pre-Warmed Cohort Study Kit ({res['course_title']})", "course", course_id)
    db.commit()
    return res
