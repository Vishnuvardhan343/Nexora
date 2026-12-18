import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agents.faculty_agents import log_faculty_agent_run
from app.agents.interest_report_agent import StudentInterestReportAgent
from app.agents.university_agents import (
    AccreditationReportAgent,
    TrainingApprovalAgent,
    TrendAlignmentAgent,
    UniversityInsightAgent,
)
from app.auth.security import get_password_hash, require_role
from app.database import get_db
from app.models.faculty_models import (
    CourseSkillMapping,
    CurriculumImpactSimulation,
    FacultyCourseAssignment,
    FacultyProfile,
    FacultyTrainingRequest,
    IndustryRequirement,
    Recommendation,
    RecommendationReview,
    SkillGapAnalysis,
    SkillGapItem,
    StudentInterestLog,
    StudentPerformanceSnapshot,
    SyllabusDocument,
)
from app.models.models import Course, ExamAttempt, StudentProfile, User
from app.models.university_models import (
    AccreditationReport,
    ApprovalDecision,
    Department,
    DepartmentPerformanceSummary,
    Program,
    UniversityAuditLog,
    UniversityProfile,
    UniversityRecommendationReview,
)
from app.services.faculty_pdf_service import generate_faculty_report_pdf

router = APIRouter(prefix="/api/university", tags=["University"])


def _get_university_profile(user: User, db: Session) -> UniversityProfile:
    up = db.query(UniversityProfile).filter(UniversityProfile.user_id == user.id).first()
    if not up:
        up = UniversityProfile(
            user_id=user.id,
            institution=user.institution or "",
            designation="Principal & Dean of Academic Affairs",
            office="Academic Governance & Accreditation Cell",
        )
        db.add(up)
        db.commit()
        db.refresh(up)
    return up


def _compute_real_department_metrics(db: Session, d: Department) -> Dict[str, Any]:
    """Compute real live metrics for a department strictly from database records (0 when empty)."""
    dept_faculty = db.query(FacultyProfile).filter(
        (FacultyProfile.department_id == d.id) | (FacultyProfile.department == d.name)
    ).all()
    fac_ids = [fp.id for fp in dept_faculty]

    dept_students = db.query(StudentProfile).filter(
        (StudentProfile.department_id == d.id) | (StudentProfile.branch == d.name)
    ).all()
    stu_ids = [sp.id for sp in dept_students]

    assignments = (
        db.query(FacultyCourseAssignment).filter(FacultyCourseAssignment.faculty_id.in_(fac_ids)).all()
        if fac_ids
        else []
    )
    course_ids = list({a.course_id for a in assignments})

    mappings = (
        db.query(CourseSkillMapping).filter(CourseSkillMapping.course_id.in_(course_ids)).all()
        if course_ids
        else []
    )
    verified_maps = sum(1 for m in mappings if m.verification_status == "Verified")
    coverage_pct = round((verified_maps / len(mappings)) * 100, 1) if mappings else 0.0

    analyses_ids = (
        [a.id for a in db.query(SkillGapAnalysis).filter(SkillGapAnalysis.faculty_id.in_(fac_ids)).all()]
        if fac_ids
        else []
    )
    high_gaps = (
        db.query(SkillGapItem)
        .filter(SkillGapItem.analysis_id.in_(analyses_ids), SkillGapItem.severity.in_(["High", "Critical"]))
        .count()
        if analyses_ids
        else 0
    )

    pending_training = db.query(FacultyTrainingRequest).filter(
        FacultyTrainingRequest.status == "Pending",
        (FacultyTrainingRequest.department_id == d.id)
        | (FacultyTrainingRequest.faculty_id.in_(fac_ids) if fac_ids else False),
    ).count()

    # Student readiness from real ExamAttempts or StudentPerformanceSnapshots
    attempts = (
        db.query(ExamAttempt)
        .filter(ExamAttempt.student_id.in_(stu_ids), ExamAttempt.completed_at.isnot(None))
        .all()
        if stu_ids
        else []
    )
    snaps = (
        db.query(StudentPerformanceSnapshot)
        .filter(StudentPerformanceSnapshot.student_id.in_(stu_ids))
        .all()
        if stu_ids
        else []
    )
    if attempts:
        avg_readiness = round(sum(float(a.score or 0) for a in attempts) / len(attempts), 1)
    elif snaps:
        avg_readiness = round(sum(float(s.average_score) for s in snaps) / len(snaps), 1)
    else:
        avg_readiness = 0.0

    return {
        "course_count": len(course_ids),
        "faculty_count": len(dept_faculty),
        "student_count": len(dept_students),
        "average_curriculum_coverage": coverage_pct,
        "high_priority_gap_count": high_gaps,
        "pending_approval_count": pending_training,
        "average_student_readiness": avg_readiness,
    }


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
        UniversityAuditLog(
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
class UniversityProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    designation: Optional[str] = None
    office: Optional[str] = None
    phone: Optional[str] = None
    bio: Optional[str] = None


class ApprovalDecisionRequest(BaseModel):
    decision: str  # Approved, Rejected, Revision Requested
    rationale: str
    conditions: Optional[str] = ""


class UniversityReportRequest(BaseModel):
    report_type: str
    department_id: Optional[int] = None
    academic_year: str = "2026-2027"
    semester: int = 6


# --- 1. University Overview ---
@router.get("/alerts-summary")
def get_university_alerts_summary(
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    pending_training = (
        db.query(FacultyTrainingRequest)
        .filter(FacultyTrainingRequest.status == "Pending")
        .count()
    )
    return {
        "pending_approvals": pending_training,
    }


@router.get("/dashboard")
def get_university_dashboard(
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    up = _get_university_profile(current_user, db)
    depts = db.query(Department).all()
    progs = db.query(Program).all()
    courses = db.query(Course).filter(Course.source_type == "syllabus").all()
    all_courses = db.query(Course).all()
    dept_sums = db.query(DepartmentPerformanceSummary).all()
    recs = db.query(Recommendation).order_by(Recommendation.updated_at.desc()).all()
    gap_items = db.query(SkillGapItem).all()
    snaps = db.query(StudentPerformanceSnapshot).all()
    audits = db.query(UniversityAuditLog).order_by(UniversityAuditLog.created_at.desc()).limit(6).all()

    dept_payload = []
    total_faculty = 0
    total_students = 0
    for d in depts:
        m = _compute_real_department_metrics(db, d)
        total_faculty += m["faculty_count"]
        total_students += m["student_count"]
        dept_payload.append(
            {
                "id": d.id,
                "name": d.name,
                "code": d.code,
                "average_curriculum_coverage": m["average_curriculum_coverage"],
                "high_priority_gap_count": m["high_priority_gap_count"],
                "average_student_readiness": m["average_student_readiness"],
            }
        )

    insight = UniversityInsightAgent().run({"departments": dept_payload})
    log_faculty_agent_run(db, "university_insight_agent", current_user.id, {"departments": len(depts)}, insight)

    pending_training = db.query(FacultyTrainingRequest).filter(FacultyTrainingRequest.status == "Pending").order_by(FacultyTrainingRequest.created_at.desc()).all()
    high_gaps = [g for g in gap_items if g.severity in {"High", "Critical"}]

    # Top institution-wide skill gaps
    gap_counts: Dict[str, int] = {}
    for g in gap_items:
        sname = g.skill.name if g.skill else "Skill"
        gap_counts[sname] = gap_counts.get(sname, 0) + 1
    top_gaps_chart = [{"skill": k, "count": v} for k, v in sorted(gap_counts.items(), key=lambda x: x[1], reverse=True)[:6]]

    total_faculty = total_faculty or db.query(User).filter(User.role == "faculty").count()
    total_students = total_students or db.query(User).filter(User.role == "student").count()
    at_risk_total = sum(1 for s in snaps if s.pass_status == "At Risk" or s.average_score < 60)

    return {
        "user_name": current_user.full_name,
        "institution": up.institution,
        "designation": up.designation,
        "insights": insight["insights"],
        "kpis": {
            "total_departments": len(depts),
            "total_programs": len(progs),
            "total_courses": len(all_courses),
            "syllabus_courses": len(courses),
            "total_faculty": total_faculty,
            "total_students": total_students,
            "pending_approvals": len(pending_training),
            "high_priority_gaps": len(high_gaps),
            "average_student_readiness": insight["average_readiness"],
        },
        "pending_approvals": [
            {
                "id": tr.id,
                "title": tr.title,
                "course": f"{tr.request_type} • {tr.domain}",
                "department": tr.faculty.department if tr.faculty else "Department",
                "faculty": tr.faculty.user.full_name if tr.faculty and tr.faculty.user else "Faculty",
                "priority": f"{tr.student_demand_count} Students" if tr.student_demand_count else "Faculty Request",
                "status": tr.status,
                "submitted_date": tr.created_at.strftime("%Y-%m-%d"),
            }
            for tr in pending_training[:6]
        ],
        "department_alignment_chart": [
            {
                "department": d["code"],
                "coverage": d["average_curriculum_coverage"],
                "readiness": d["average_student_readiness"],
            }
            for d in dept_payload
        ],
        "top_gaps_chart": top_gaps_chart,
        "readiness_snapshot": {
            "average_readiness": insight["average_readiness"],
            "at_risk_count": at_risk_total,
        },
        "recent_decisions": [
            {
                "id": a.id,
                "action": a.action,
                "entity_type": a.entity_type,
                "created_at": a.created_at.isoformat(),
            }
            for a in audits
        ],
    }


# --- 2. University Profile ---
@router.get("/profile")
def get_university_profile(
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    up = _get_university_profile(current_user, db)
    return {
        "full_name": current_user.full_name,
        "email": current_user.email,
        "college_id": current_user.college_id,
        "role": current_user.role,
        "institution": up.institution,
        "designation": up.designation,
        "office": up.office,
        "phone": up.phone,
        "bio": up.bio,
    }


@router.put("/profile")
def update_university_profile(
    payload: UniversityProfileUpdate,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    up = _get_university_profile(current_user, db)
    if payload.full_name is not None and payload.full_name.strip():
        current_user.full_name = payload.full_name.strip()
    if payload.designation is not None:
        up.designation = payload.designation.strip()
    if payload.office is not None:
        up.office = payload.office.strip()
    if payload.phone is not None:
        up.phone = payload.phone.strip()
    if payload.bio is not None:
        up.bio = payload.bio.strip()

    _audit(db, current_user, "Updated University Profile", "university_profile", up.id, None, payload.model_dump())
    db.commit()
    return get_university_profile(current_user=current_user, db=db)


class BranchCreateRequest(BaseModel):
    name: str
    code: str


class HodCreateRequest(BaseModel):
    department_id: int
    full_name: str
    email: str
    college_id: str
    temporary_password: str


# --- 3. Departments ---
@router.get("/departments")
def list_departments(
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    depts_q = db.query(Department)
    if current_user.institution_id:
        depts_q = depts_q.filter((Department.institution_id == current_user.institution_id) | (Department.institution_id.is_(None)))
    depts = depts_q.all()
    hod_ids = [d.hod_user_id for d in depts if d.hod_user_id]
    hod_map = {u.id: u for u in db.query(User).filter(User.id.in_(hod_ids)).all()} if hod_ids else {}
    rows = []
    for d in depts:
        m = _compute_real_department_metrics(db, d)
        rows.append(
            {
                "id": d.id,
                "name": d.name,
                "code": d.code,
                "institution": d.institution,
                "hod_user_id": d.hod_user_id,
                "hod_name": hod_map[d.hod_user_id].full_name if d.hod_user_id in hod_map else None,
                "hod_email": hod_map[d.hod_user_id].email if d.hod_user_id in hod_map else None,
                "hod_college_id": hod_map[d.hod_user_id].college_id if d.hod_user_id in hod_map else None,
                "program_count": len(d.programs),
                **m,
            }
        )
    return rows


@router.post("/departments")
def create_branch(
    payload: BranchCreateRequest,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    name = payload.name.strip()
    code = payload.code.strip().upper()
    if not name or not code:
        raise HTTPException(status_code=400, detail="Branch name and code are required.")
    if db.query(Department).filter((Department.name == name) | (Department.code == code)).first():
        raise HTTPException(status_code=400, detail="A branch with this name or code already exists.")

    inst_name = current_user.institution or ""
    dept = Department(
        institution_id=current_user.institution_id,
        institution=inst_name,
        name=name,
        code=code,
        status="Active",
    )
    db.add(dept)
    db.flush()
    _audit(db, current_user, "Created Branch", "department", dept.id, None, {"name": name, "code": code})
    db.commit()
    return {"id": dept.id, "name": dept.name, "code": dept.code}


@router.get("/hods")
def list_hods(
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    q = db.query(User).filter(User.role == "hod")
    if current_user.institution_id:
        q = q.filter(User.institution_id == current_user.institution_id)
    hods = q.order_by(User.created_at.desc()).all()
    return [
        {
            "id": h.id,
            "full_name": h.full_name,
            "email": h.email,
            "college_id": h.college_id,
            "department": h.department,
            "department_id": h.department_id,
            "status": h.status,
            "must_change_password": h.must_change_password,
        }
        for h in hods
    ]


@router.post("/hods")
def create_or_assign_hod(
    payload: HodCreateRequest,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    dept = db.query(Department).filter(Department.id == payload.department_id).first()
    if not dept:
        raise HTTPException(status_code=404, detail="Branch/Department not found.")
    if current_user.institution_id and dept.institution_id and dept.institution_id != current_user.institution_id:
        raise HTTPException(status_code=403, detail="Cannot assign HOD to a branch outside your institution.")
    if len(payload.temporary_password) < 6:
        raise HTTPException(status_code=400, detail="Temporary password must be at least 6 characters.")

    email = payload.email.strip().lower()
    college_id = payload.college_id.strip()
    existing_email = db.query(User).filter(User.email == email).first()
    if existing_email:
        raise HTTPException(
            status_code=400,
            detail=f"Email '{email}' is already assigned to {existing_email.full_name} ({existing_email.role}). Use a unique email for the HOD.",
        )
    existing_cid = db.query(User).filter(User.college_id == college_id).first()
    if existing_cid:
        raise HTTPException(
            status_code=400,
            detail=f"College ID '{college_id}' is already assigned to {existing_cid.full_name}. Use a unique College ID.",
        )

    hod = User(
        full_name=payload.full_name.strip(),
        email=email,
        college_id=college_id,
        password_hash=get_password_hash(payload.temporary_password),
        role="hod",
        department=dept.name,
        institution=current_user.institution or dept.institution,
        institution_id=current_user.institution_id or dept.institution_id,
        department_id=dept.id,
        must_change_password=True,
        status="Active",
    )
    db.add(hod)
    db.flush()

    dept.hod_user_id = hod.id
    if not dept.institution_id and current_user.institution_id:
        dept.institution_id = current_user.institution_id

    _audit(db, current_user, "Provisioned Branch HOD", "user", hod.id, None, {"department": dept.code, "email": email})
    db.commit()
    return {
        "id": hod.id,
        "full_name": hod.full_name,
        "email": hod.email,
        "college_id": hod.college_id,
        "department_id": dept.id,
        "department": dept.name,
    }


@router.get("/departments/{department_id}")
def get_department_detail(
    department_id: int,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    d = db.query(Department).filter(Department.id == department_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Department not found")
    m = _compute_real_department_metrics(db, d)
    courses = db.query(Course).filter(Course.source_type == "syllabus").all()

    return {
        "id": d.id,
        "name": d.name,
        "code": d.code,
        "institution": d.institution,
        "programs": [{"id": p.id, "name": p.name, "degree": p.degree, "duration_years": p.duration_years} for p in d.programs],
        "courses": [{"id": c.id, "title": c.title, "domain": c.domain, "level": c.level} for c in courses],
        "summary": {
            "faculty_count": m["faculty_count"],
            "student_count": m["student_count"],
            "average_curriculum_coverage": m["average_curriculum_coverage"],
            "average_student_readiness": m["average_student_readiness"],
            "high_priority_gap_count": m["high_priority_gap_count"],
        },
        "pending_recommendations": [],
    }


# --- 4. Curriculum Alignment ---
@router.get("/curriculum-alignment")
def get_curriculum_alignment(
    department_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    courses = db.query(Course).filter(Course.source_type == "syllabus").all()
    mappings = db.query(CourseSkillMapping).all()
    gaps = db.query(SkillGapItem).all()
    depts = list_departments(current_user=current_user, db=db)

    fully_covered = sum(1 for m in mappings if m.verification_status == "Verified")
    partial = sum(1 for g in gaps if g.gap_type == "Partially Covered")
    missing = sum(1 for g in gaps if g.gap_type == "Missing")
    outdated = sum(1 for g in gaps if g.gap_type == "Outdated")

    matrix = []
    for c in courses:
        c_maps = [m for m in mappings if m.course_id == c.id]
        verified_cnt = sum(1 for m in c_maps if m.verification_status == "Verified")
        matrix.append(
            {
                "course_id": c.id,
                "course_title": c.title,
                "domain": c.domain,
                "verified_skills": [m.skill.name for m in c_maps if m.skill and m.verification_status == "Verified"],
                "unverified_skills": [m.skill.name for m in c_maps if m.skill and m.verification_status != "Verified"],
                "coverage_pct": round((verified_cnt / len(c_maps)) * 100) if c_maps else 0,
            }
        )

    return {
        "summary": {
            "fully_covered": fully_covered,
            "partially_covered": partial,
            "missing": missing,
            "outdated": outdated,
        },
        "departments": depts if not department_id else [d for d in depts if d["id"] == department_id],
        "course_matrix": matrix,
    }


@router.get("/curriculum-alignment/departments/{department_id}")
def get_department_curriculum_alignment(
    department_id: int,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    return get_curriculum_alignment(department_id=department_id, current_user=current_user, db=db)


# --- 5. Gap Analysis Oversight (Read-Only for University) ---
@router.get("/gap-analysis")
def list_university_gap_analyses(
    severity: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    analyses = db.query(SkillGapAnalysis).order_by(SkillGapAnalysis.created_at.desc()).all()
    rows = []
    for a in analyses:
        for it in a.items:
            if severity and severity != "all" and it.severity != severity:
                continue
            rows.append(
                {
                    "analysis_id": a.id,
                    "item_id": it.id,
                    "course_id": a.course_id,
                    "course_title": a.course.title if a.course else "",
                    "department": a.analysis.course.domain if hasattr(a, "analysis") and a.analysis and a.analysis.course else (a.course.domain if a.course else "Department"),
                    "skill_name": it.skill.name if it.skill else "",
                    "gap_type": it.gap_type,
                    "severity": it.severity,
                    "confidence_score": it.confidence_score,
                    "recommended_action_type": it.recommended_action_type,
                    "faculty_decision": it.faculty_decision,
                    "faculty_note": it.faculty_note,
                    "evidence_source": it.evidence_source,
                    "current_coverage": it.current_coverage,
                    "expected_coverage": it.expected_coverage,
                    "analysis_date": a.created_at.strftime("%Y-%m-%d"),
                }
            )
    return rows


@router.get("/gap-analysis/{analysis_id}")
def get_university_gap_analysis_detail(
    analysis_id: int,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    a = db.query(SkillGapAnalysis).filter(SkillGapAnalysis.id == analysis_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Gap analysis not found")
    return {
        "id": a.id,
        "course_title": a.course.title if a.course else "",
        "academic_year": a.academic_year,
        "semester": a.semester,
        "summary": json.loads(a.summary_json or "{}"),
        "items": [
            {
                "id": it.id,
                "skill_name": it.skill.name if it.skill else "",
                "severity": it.severity,
                "faculty_decision": it.faculty_decision,
                "faculty_note": it.faculty_note,
                "evidence_source": it.evidence_source,
            }
            for it in a.items
        ],
    }


# --- 6. Faculty Training & Student Session Approvals (Zero Syllabus-Change Approvals) ---
@router.get("/training-approvals")
@router.get("/approvals")
def list_training_approvals(
    status_filter: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    query = db.query(FacultyTrainingRequest)
    if status_filter and status_filter != "all":
        query = query.filter(FacultyTrainingRequest.status == status_filter)
    reqs = query.order_by(FacultyTrainingRequest.created_at.desc()).all()

    return [
        {
            "id": r.id,
            "title": r.title,
            "request_type": r.request_type,
            "domain": r.domain,
            "department": r.faculty.department if r.faculty else "Department",
            "faculty_name": r.faculty.user.full_name if r.faculty and r.faculty.user else "Faculty",
            "target_audience": r.target_audience,
            "student_demand_count": r.student_demand_count,
            "preferred_dates": r.preferred_dates,
            "status": r.status,
            "submitted_date": r.created_at.strftime("%Y-%m-%d"),
        }
        for r in reqs
    ]


@router.get("/training-approvals/{request_id}")
@router.get("/approvals/{request_id}")
def get_training_approval_detail(
    request_id: int,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    r = db.query(FacultyTrainingRequest).filter(FacultyTrainingRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Training/Session request not found")

    ai_summary = TrainingApprovalAgent().run(
        {
            "training_request": {
                "title": r.title,
                "request_type": r.request_type,
                "domain": r.domain,
                "target_audience": r.target_audience,
                "required_resources": r.required_resources,
                "preferred_dates": r.preferred_dates,
                "justification": r.justification,
            },
            "student_demand_count": r.student_demand_count,
        }
    )
    log_faculty_agent_run(db, "training_approval_agent", current_user.id, {"request_id": r.id}, ai_summary)

    return {
        "id": r.id,
        "title": r.title,
        "request_type": r.request_type,
        "domain": r.domain,
        "department": r.faculty.department if r.faculty else "Department",
        "faculty_name": r.faculty.user.full_name if r.faculty and r.faculty.user else "Faculty",
        "target_audience": r.target_audience,
        "student_demand_count": r.student_demand_count,
        "agenda": json.loads(r.agenda_json or "[]"),
        "required_resources": r.required_resources,
        "preferred_dates": r.preferred_dates,
        "justification": r.justification,
        "status": r.status,
        "review_comment": r.review_comment,
        "ai_summary": ai_summary,
    }


@router.post("/training-approvals/{request_id}/decision")
@router.post("/approvals/{request_id}/decision")
def decide_training_request(
    request_id: int,
    payload: ApprovalDecisionRequest,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    r = db.query(FacultyTrainingRequest).filter(FacultyTrainingRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Training/Session request not found")

    if payload.decision not in {"Approved", "Rejected", "Revision Requested", "Scheduled"}:
        raise HTTPException(status_code=400, detail="Decision must be Approved, Scheduled, Rejected, or Revision Requested")

    prev_status = r.status
    r.status = payload.decision
    r.reviewed_by = current_user.id
    r.review_comment = payload.rationale
    r.decided_at = datetime.now(timezone.utc)

    _audit(
        db,
        current_user,
        f"Training/Session Decision: {payload.decision}",
        "faculty_training_request",
        r.id,
        {"status": prev_status},
        {"status": payload.decision, "rationale": payload.rationale},
    )
    db.commit()
    return {"status": r.status, "request_id": r.id}


@router.get("/student-interests/report")
def get_university_student_interest_report(
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    """Institution-wide student interest & demand analytics report."""
    logs = db.query(StudentInterestLog).order_by(StudentInterestLog.created_at.desc()).limit(150).all()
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
    attempts = db.query(ExamAttempt).filter(ExamAttempt.completed_at.isnot(None)).all()
    score_buckets: Dict[str, List[float]] = {}
    for a in attempts:
        if a.exam and a.score is not None:
            score_buckets.setdefault(a.exam.domain, []).append(float(a.score))
    avg_by_domain = {d: round(sum(vals) / len(vals), 1) for d, vals in score_buckets.items() if vals}
    syllabus_topics = [c.title for c in db.query(Course).filter(Course.source_type == "syllabus").all()]

    report = StudentInterestReportAgent().run(
        {
            "department": "Institution-Wide",
            "interest_logs": interest_payload,
            "syllabus_topics": syllabus_topics,
            "avg_exam_scores_by_domain": avg_by_domain,
        }
    )
    log_faculty_agent_run(db, "student_interest_report_agent", current_user.id, {"scope": "university"}, report)
    return report


# --- 7. Student Readiness (Aggregated) ---
@router.get("/student-readiness")
def get_university_student_readiness(
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    depts = list_departments(current_user=current_user, db=db)
    snaps = db.query(StudentPerformanceSnapshot).all()
    attempts = db.query(ExamAttempt).filter(ExamAttempt.completed_at.isnot(None)).all()

    at_risk = sum(1 for s in snaps if s.pass_status == "At Risk" or s.average_score < 60)
    at_risk += sum(1 for a in attempts if (a.score or 0) < 60)

    assessed_depts = [d for d in depts if d["student_count"] > 0]
    avg_ready = (
        round(sum(d["average_student_readiness"] for d in assessed_depts) / len(assessed_depts), 1)
        if assessed_depts
        else (round(sum(float(a.score or 0) for a in attempts) / len(attempts), 1) if attempts else 0.0)
    )
    most_improved = (
        max(assessed_depts, key=lambda d: d["average_student_readiness"])["name"]
        if assessed_depts and any(d["average_student_readiness"] > 0 for d in assessed_depts)
        else "None yet"
    )

    # Compute actual weakest skill area from exam reports or snapshots
    weak_counts: Dict[str, int] = {}
    for s in snaps:
        if s.weakest_skill:
            weak_counts[s.weakest_skill.name] = weak_counts.get(s.weakest_skill.name, 0) + 1
    for a in attempts:
        try:
            rep = json.loads(a.report_json or "{}")
            for w in rep.get("weak_areas", []):
                weak_counts[w] = weak_counts.get(w, 0) + 1
        except Exception:
            pass
    weakest_area = max(weak_counts, key=weak_counts.get) if weak_counts else "None yet"

    # Real monthly trend from completed exam attempts
    month_buckets: Dict[str, List[float]] = {}
    for a in sorted(attempts, key=lambda x: x.completed_at):
        m_label = a.completed_at.strftime("%b %Y")
        month_buckets.setdefault(m_label, []).append(float(a.score or 0))
    trend_series = [
        {"month": m_lbl, "readiness": round(sum(vals) / len(vals), 1)}
        for m_lbl, vals in month_buckets.items()
    ]

    total_assessed = len({a.student_id for a in attempts}) + len({s.student_id for s in snaps})

    return {
        "kpis": {
            "average_readiness": avg_ready,
            "students_assessed": total_assessed,
            "at_risk_students": at_risk,
            "most_improved_department": most_improved,
            "weakest_skill_area": weakest_area,
        },
        "departments": depts,
        "trend_series": trend_series,
    }


@router.get("/student-readiness/departments/{department_id}")
def get_department_readiness(
    department_id: int,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    data = get_university_student_readiness(current_user=current_user, db=db)
    data["departments"] = [d for d in data["departments"] if d["id"] == department_id]
    return data


# --- 8. Faculty Activity ---
@router.get("/faculty-activity")
def list_faculty_activity(
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    fps = db.query(FacultyProfile).all()
    result = []
    for fp in fps:
        assigned = db.query(FacultyCourseAssignment).filter(FacultyCourseAssignment.faculty_id == fp.id).count()
        uploads = db.query(SyllabusDocument).filter(SyllabusDocument.faculty_id == fp.id).count()
        analyses = db.query(SkillGapAnalysis).filter(SkillGapAnalysis.faculty_id == fp.id).count()
        training_reqs = db.query(FacultyTrainingRequest).filter(FacultyTrainingRequest.faculty_id == fp.id).count()
        pending_reqs = db.query(FacultyTrainingRequest).filter(FacultyTrainingRequest.faculty_id == fp.id, FacultyTrainingRequest.status == "Pending").count()
        result.append(
            {
                "faculty_id": fp.id,
                "faculty_name": fp.user.full_name if fp.user else "Faculty",
                "department": fp.department or (fp.user.department if fp.user else "") or "Department",
                "assigned_courses": assigned,
                "syllabus_uploads": uploads,
                "gap_analyses_completed": analyses,
                "recommendations_forwarded": training_reqs,
                "pending_reviews": pending_reqs,
                "avg_review_time": "N/A",
            }
        )
    return result


@router.get("/faculty-activity/{faculty_id}")
def get_faculty_activity_detail(
    faculty_id: int,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    fp = db.query(FacultyProfile).filter(FacultyProfile.id == faculty_id).first()
    if not fp:
        raise HTTPException(status_code=404, detail="Faculty not found")
    revs = db.query(RecommendationReview).filter(RecommendationReview.reviewer_id == fp.user_id).order_by(RecommendationReview.created_at.desc()).limit(10).all()
    return {
        "faculty_name": fp.user.full_name if fp.user else "",
        "department": fp.department,
        "designation": fp.designation,
        "reviews": [
            {"action": rv.action, "comment": rv.comment, "new_status": rv.new_status, "created_at": rv.created_at.isoformat()}
            for rv in revs
        ],
    }


# --- 9. Industry Trends ---
@router.get("/industry-trends")
def get_university_industry_trends(
    domain: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    mappings = db.query(CourseSkillMapping).filter(CourseSkillMapping.verification_status == "Verified").all()
    covered = [m.skill.name for m in mappings if m.skill]
    query = db.query(IndustryRequirement)
    if domain and domain != "all":
        query = query.filter(IndustryRequirement.domain == domain)
    reqs = query.all()

    out = TrendAlignmentAgent().run(
        {
            "covered_skills": covered,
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
    )
    log_faculty_agent_run(db, "trend_alignment_agent", current_user.id, {"domain": domain or "all"}, {"total": out["total"]})
    return out["trends"]


# --- 10. Reports & Audit ---
@router.post("/reports/generate")
def generate_university_report(
    payload: UniversityReportRequest,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    depts = list_departments(current_user=current_user, db=db)
    agent_out = AccreditationReportAgent().run({"report_type": payload.report_type, "departments": depts})
    log_faculty_agent_run(db, "accreditation_report_agent", current_user.id, payload.model_dump(), agent_out)

    headers = ["Department", "Code", "Coverage %", "High Gaps", "Readiness %"]
    rows = [
        [d["name"], d["code"], f"{d['average_curriculum_coverage']}%", str(d["high_priority_gap_count"]), f"{d['average_student_readiness']}%"]
        for d in depts
    ]

    rep = AccreditationReport(
        report_type=payload.report_type,
        academic_year=payload.academic_year,
        department_id=payload.department_id,
        generated_by=current_user.id,
        summary_json=json.dumps({"headers": headers, "rows": rows, "summary": agent_out["summary"]}),
    )
    db.add(rep)
    db.flush()
    _audit(db, current_user, "Generated University Report", "accreditation_report", rep.id, None, {"report_type": payload.report_type})
    db.commit()
    return {"id": rep.id, "title": f"{payload.report_type} ({payload.academic_year})", "headers": headers, "rows": rows, "summary": agent_out["summary"]}


@router.get("/reports")
def list_university_reports(
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    reps = db.query(AccreditationReport).order_by(AccreditationReport.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "report_type": r.report_type,
            "academic_year": r.academic_year,
            "created_at": r.created_at.isoformat(),
        }
        for r in reps
    ]


@router.get("/reports/{report_id}/download")
def download_university_report(
    report_id: int,
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    r = db.query(AccreditationReport).filter(AccreditationReport.id == report_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Report not found")
    up = _get_university_profile(current_user, db)
    data = json.loads(r.summary_json or "{}")
    pdf_bytes = generate_faculty_report_pdf(
        title=f"{r.report_type} ({r.academic_year})",
        report_type=r.report_type,
        faculty_name=current_user.full_name,
        department=up.institution,
        academic_year=r.academic_year,
        generated_at=r.created_at.strftime("%Y-%m-%d %H:%M UTC"),
        summary_points=data.get("summary", []),
        headers=data.get("headers", []),
        rows=data.get("rows", []),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="NEXORA_University_Report_{r.id}.pdf"'},
    )


@router.get("/audit-logs")
def list_university_audit_logs(
    current_user: User = Depends(require_role(["university"])),
    db: Session = Depends(get_db),
):
    logs = db.query(UniversityAuditLog).order_by(UniversityAuditLog.created_at.desc()).limit(50).all()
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
