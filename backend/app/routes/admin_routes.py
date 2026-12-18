import csv
import io
import json
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.agents.admin_agents import (
    AdminInsightAgent,
    AuditSummaryAgent,
    DataQualityAgent,
    ImportMappingAgent,
)
from app.agents.base import DEFAULT_DAILY_LIMITS, BaseAgent
from app.agents.faculty_agents import log_faculty_agent_run
from app.auth.security import get_password_hash, require_role
from app.database import get_db
from app.models.admin_models import (
    AdminProfile,
    AdminReport,
    AgentConfig,
    AiUsageLedger,
    ApiKeyConfig,
    ApiLog,
    DataImportJob,
    FeatureFlag,
    Institution,
    SystemSetting,
)
from app.models.faculty_models import AgentLog, AuditLog
from app.models.models import Certification, Course, Job, MockExam, Question, User
from app.models.university_models import Department, Program, UniversityProfile
from app.services.faculty_pdf_service import generate_faculty_report_pdf

router = APIRouter(prefix="/api/admin", tags=["Admin"])


def _get_admin_profile(user: User, db: Session) -> AdminProfile:
    ap = db.query(AdminProfile).filter(AdminProfile.user_id == user.id).first()
    if not ap:
        ap = AdminProfile(user_id=user.id)
        db.add(ap)
        db.commit()
        db.refresh(ap)
    return ap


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


def _sanitize_text(raw: Optional[str]) -> str:
    if not raw:
        return ""
    return raw.replace("password_hash", "[REDACTED]").replace("secret", "[REDACTED]")[:600]


# --- Schemas ---
class AdminProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    bio: Optional[str] = None


class UserCreateRequest(BaseModel):
    full_name: str
    email: str
    college_id: str
    role: str
    department: Optional[str] = ""
    institution: Optional[str] = ""
    institution_id: Optional[int] = None
    designation: Optional[str] = "Principal & Dean of Academic Affairs"
    must_change_password: bool = True
    temporary_password: str


class UserUpdateRequest(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    college_id: Optional[str] = None
    role: Optional[str] = None
    department: Optional[str] = None
    institution: Optional[str] = None
    status: Optional[str] = None


class StatusPatchRequest(BaseModel):
    status: str


class ResetPasswordRequest(BaseModel):
    new_password: str


class InstitutionPayload(BaseModel):
    name: str
    code: str
    location: str = ""
    status: str = "Active"


class DepartmentPayload(BaseModel):
    institution_id: Optional[int] = None
    name: str
    code: str
    status: str = "Active"


class ProgramPayload(BaseModel):
    department_id: int
    name: str
    degree: str = "B.Tech"
    duration_years: int = 4
    status: str = "Active"


class CoursePayload(BaseModel):
    title: str
    provider: str
    description: str
    domain: str
    level: str = "Intermediate"
    duration: str = "8 Weeks"
    price_type: str = "free"
    price: float = 0.0
    url: str
    thumbnail_url: str = "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=800&q=80"
    skills_csv: str = ""
    source_type: str = "external"
    rating: float = 4.6


class CertificationPayload(BaseModel):
    title: str
    provider: str
    skill_area: str
    level: str = "Intermediate"
    duration: str = "20 Hours"
    price_type: str = "free"
    price: float = 0.0
    url: str
    badge_url: str = "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=600&q=80"


class JobPayload(BaseModel):
    title: str
    company: str
    location: str
    employment_type: str = "Full-time"
    salary_range: Optional[str] = ""
    description: str
    required_skills_csv: str
    apply_url: str


class MockExamPayload(BaseModel):
    title: str
    domain: str
    duration_minutes: int = 15
    total_questions: int = 5
    difficulty: str = "Intermediate"
    status: str = "Active"


class QuestionPayload(BaseModel):
    exam_id: int
    question_text: str
    option_a: str
    option_b: str
    option_c: str
    option_d: str
    correct_option: str
    skill_tag: str
    difficulty: str = "Intermediate"
    explanation: str = ""


class SettingsUpdateRequest(BaseModel):
    settings: Dict[str, str]


class FeatureFlagsUpdateRequest(BaseModel):
    flags: Dict[str, bool]


class ApiKeyCreateRequest(BaseModel):
    label: str
    provider: str = "groq"
    api_key: str
    model_override: Optional[str] = None


class AdminReportRequest(BaseModel):
    report_type: str
    role_filter: str = "all"
    status_filter: str = "all"


# --- 1. Admin Overview ---
@router.get("/alerts-summary")
def get_admin_alerts_summary(
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    failed_agents = db.query(AgentLog).filter(AgentLog.status == "failed").count()
    pending_imports = (
        db.query(DataImportJob)
        .filter(DataImportJob.status.in_(["Pending", "Processing"]))
        .count()
    )
    api_logs = db.query(ApiLog).order_by(ApiLog.created_at.desc()).limit(500).all()
    api_errors = sum(1 for l in api_logs if l.status_code >= 400)
    return {
        "failed_agent_runs": failed_agents,
        "pending_imports": pending_imports,
        "api_error_requests": api_errors,
        "total": failed_agents + pending_imports + api_errors,
    }


@router.get("/dashboard")
def get_admin_dashboard(
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    users = db.query(User).all()
    insts = db.query(Institution).filter(Institution.status == "Active").count()
    depts = db.query(Department).filter(Department.status == "Active").count()
    courses = db.query(Course).all()
    certs = db.query(Certification).all()
    jobs = db.query(Job).all()
    exams = db.query(MockExam).all()
    agent_logs = db.query(AgentLog).all()
    imports = db.query(DataImportJob).order_by(DataImportJob.created_at.desc()).all()
    audits = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(8).all()

    failed_agents = sum(1 for a in agent_logs if a.status == "failed")
    slow_agents = sum(1 for a in agent_logs if (a.latency_ms or 0) > 1000)
    success_agents = sum(1 for a in agent_logs if a.status == "success")
    pending_imports = sum(1 for i in imports if i.status in {"Pending", "Processing"})
    failed_imports = sum(1 for i in imports if i.status == "Failed")

    insight = AdminInsightAgent().run(
        {
            "failed_agents": failed_agents,
            "pending_imports": pending_imports,
            "failed_imports": failed_imports,
            "total_users": len(users),
        }
    )
    dq = DataQualityAgent().run(
        {
            "courses": [{"title": c.title, "url": c.url, "skills_csv": c.skills_csv} for c in courses],
            "certifications": [{"title": c.title, "url": c.url} for c in certs],
            "jobs": [{"title": j.title, "salary_range": j.salary_range} for j in jobs],
            "exams": [
                {"title": e.title, "total_questions": e.total_questions, "actual_questions": len(e.questions)}
                for e in exams
            ],
        }
    )
    log_faculty_agent_run(db, "admin_insight_agent", current_user.id, {"users": len(users)}, insight)

    api_logs = db.query(ApiLog).order_by(ApiLog.created_at.desc()).limit(500).all()
    api_errors = sum(1 for l in api_logs if l.status_code >= 400)
    api_avg_lat = round(sum(l.latency_ms for l in api_logs) / max(len(api_logs), 1))

    return {
        "admin_name": current_user.full_name,
        "environment": "Development (SQLite Local)",
        "kpis": {
            "total_users": len(users),
            "students": sum(1 for u in users if u.role == "student"),
            "faculty": sum(1 for u in users if u.role == "faculty"),
            "hod_users": sum(1 for u in users if u.role == "hod"),
            "university_users": sum(1 for u in users if u.role == "university"),
            "admin_users": sum(1 for u in users if u.role == "admin"),
            "active_institutions": insts,
            "active_departments": depts,
            "courses": len(courses),
            "certifications": len(certs),
            "jobs": len(jobs),
            "failed_agent_runs": failed_agents,
            "pending_imports": pending_imports,
            "api_error_requests": api_errors,
        },
        "agent_health": {
            "total": len(agent_logs),
            "successful": success_agents,
            "failed": failed_agents,
            "slow": slow_agents,
        },
        "api_health": {
            "total_requests": len(api_logs),
            "error_requests": api_errors,
            "avg_latency_ms": api_avg_lat,
        },
        "data_completeness": {
            "total_issues": dq["total_issues"],
            "issues": dq["issues"][:5],
        },
        "system_alerts": insight["alerts"],
        "recent_imports": [
            {
                "id": imp.id,
                "import_type": imp.import_type,
                "file_name": imp.file_name,
                "status": imp.status,
                "total_rows": imp.total_rows,
                "successful_rows": imp.successful_rows,
                "failed_rows": imp.failed_rows,
                "created_at": imp.created_at.isoformat(),
            }
            for imp in imports[:5]
        ],
        "recent_activity": [
            {
                "id": a.id,
                "action": a.action,
                "role": a.role,
                "entity_type": a.entity_type,
                "created_at": a.created_at.isoformat(),
            }
            for a in audits
        ],
    }


# --- 2. Admin Profile ---
@router.get("/profile")
def get_admin_profile(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    ap = _get_admin_profile(current_user, db)
    return {
        "full_name": current_user.full_name,
        "email": current_user.email,
        "college_id": current_user.college_id,
        "role": current_user.role,
        "phone": ap.phone,
        "bio": ap.bio,
    }


@router.put("/profile")
def update_admin_profile(
    payload: AdminProfileUpdate,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    ap = _get_admin_profile(current_user, db)
    if payload.full_name is not None and payload.full_name.strip():
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        ap.phone = payload.phone.strip()
    if payload.bio is not None:
        ap.bio = payload.bio.strip()
    _audit(db, current_user, "Updated Admin Profile", "admin_profile", ap.id, None, payload.model_dump())
    db.commit()
    return get_admin_profile(current_user=current_user, db=db)


# --- 3. User Management ---
@router.get("/users")
def list_users(
    role: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    query = db.query(User)
    if role and role != "all":
        query = query.filter(User.role == role)
    if status_filter and status_filter != "all":
        query = query.filter(User.status == status_filter)
    users = query.order_by(User.created_at.desc()).all()

    results = []
    for u in users:
        if q:
            hay = f"{u.full_name} {u.email} {u.college_id} {u.department or ''}".lower()
            if q.lower() not in hay:
                continue
        results.append(
            {
                "id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "college_id": u.college_id,
                "role": u.role,
                "department": u.department or "",
                "institution": u.institution or "",
                "status": u.status,
                "created_at": u.created_at.isoformat(),
                "last_login": u.last_login.isoformat() if u.last_login else None,
            }
        )
    return results


@router.post("/users")
def create_user(
    payload: UserCreateRequest,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    if payload.role not in {"student", "faculty", "hod", "university", "admin"}:
        raise HTTPException(status_code=400, detail="Invalid role")
    if len(payload.temporary_password) < 6:
        raise HTTPException(status_code=400, detail="Temporary password must be at least 6 characters")
    if db.query(User).filter((User.email == payload.email.lower()) | (User.college_id == payload.college_id)).first():
        raise HTTPException(status_code=400, detail="A user with this email or college ID already exists")

    inst_name = (payload.institution or "").strip()
    inst_id = payload.institution_id
    if inst_id:
        inst_obj = db.query(Institution).filter(Institution.id == inst_id).first()
        if not inst_obj:
            raise HTTPException(status_code=404, detail="Institution not found")
        inst_name = inst_obj.name
    else:
        inst_obj = db.query(Institution).filter(Institution.name == inst_name).first()
        if inst_obj:
            inst_id = inst_obj.id

    u = User(
        full_name=payload.full_name.strip(),
        email=payload.email.strip().lower(),
        college_id=payload.college_id.strip(),
        password_hash=get_password_hash(payload.temporary_password),
        role=payload.role,
        department=payload.department or "",
        institution=inst_name,
        institution_id=inst_id,
        must_change_password=payload.must_change_password,
        status="Active",
    )
    db.add(u)
    db.flush()

    if payload.role == "university":
        db.add(
            UniversityProfile(
                user_id=u.id,
                institution=inst_name,
                designation=(payload.designation or "Principal & Dean of Academic Affairs").strip(),
            )
        )

    _audit(db, current_user, "Provisioned User Account", "user", u.id, None, {"email": u.email, "role": u.role, "institution_id": inst_id})
    db.commit()
    return {"id": u.id, "email": u.email, "role": u.role, "status": u.status, "institution_id": inst_id}


@router.get("/users/{user_id}")
def get_user_detail(user_id: int, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    logs = db.query(AuditLog).filter(AuditLog.user_id == u.id).order_by(AuditLog.created_at.desc()).limit(10).all()
    return {
        "id": u.id,
        "full_name": u.full_name,
        "email": u.email,
        "college_id": u.college_id,
        "role": u.role,
        "department": u.department or "",
        "institution": u.institution or "",
        "status": u.status,
        "activity": [{"action": l.action, "entity_type": l.entity_type, "created_at": l.created_at.isoformat()} for l in logs],
    }


@router.put("/users/{user_id}")
def update_user(
    user_id: int,
    payload: UserUpdateRequest,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")

    if payload.role and payload.role != u.role and u.role == "admin":
        active_admins = db.query(User).filter(User.role == "admin", User.status == "Active").count()
        if active_admins <= 1:
            raise HTTPException(status_code=400, detail="Cannot remove the last active admin account")

    prev = {"role": u.role, "status": u.status, "department": u.department}
    if payload.full_name is not None:
        u.full_name = payload.full_name.strip()
    if payload.email is not None:
        u.email = payload.email.strip().lower()
    if payload.college_id is not None:
        u.college_id = payload.college_id.strip()
    if payload.role is not None:
        u.role = payload.role
    if payload.department is not None:
        u.department = payload.department
    if payload.institution is not None:
        u.institution = payload.institution
    if payload.status is not None:
        u.status = payload.status

    _audit(db, current_user, "Updated User Account", "user", u.id, prev, {"role": u.role, "status": u.status})
    db.commit()
    return {"status": "updated"}


@router.patch("/users/{user_id}/status")
def patch_user_status(
    user_id: int,
    payload: StatusPatchRequest,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    if u.id == current_user.id and payload.status != "Active":
        raise HTTPException(status_code=400, detail="Admins cannot deactivate their own account")
    if u.role == "admin" and payload.status != "Active":
        active_admins = db.query(User).filter(User.role == "admin", User.status == "Active").count()
        if active_admins <= 1:
            raise HTTPException(status_code=400, detail="Cannot deactivate the last active admin account")

    prev = u.status
    u.status = payload.status
    _audit(db, current_user, f"Changed User Status to {payload.status}", "user", u.id, {"status": prev}, {"status": payload.status})
    db.commit()
    return {"status": u.status}


@router.post("/users/{user_id}/reset-password")
def reset_user_password(
    user_id: int,
    payload: ResetPasswordRequest,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    if len(payload.new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    u.password_hash = get_password_hash(payload.new_password)
    u.must_change_password = True
    _audit(db, current_user, "Reset User Password", "user", u.id, None, {"reset": True})
    db.commit()
    return {"status": "password_reset"}


# --- 4. Institutions, Departments & Programs ---
@router.get("/institutions")
def list_institutions(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    insts = db.query(Institution).all()
    depts = db.query(Department).all()
    progs = db.query(Program).all()
    users = db.query(User).all()
    return [
        {
            "id": i.id,
            "name": i.name,
            "code": i.code,
            "location": i.location,
            "status": i.status,
            "department_count": sum(1 for d in depts if d.institution_id == i.id),
            "program_count": sum(1 for p in progs if any(d.id == p.department_id and d.institution_id == i.id for d in depts)),
            "user_count": sum(1 for u in users if (u.institution or "").lower() == i.name.lower()),
        }
        for i in insts
    ]


@router.post("/institutions")
def create_institution(payload: InstitutionPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    if db.query(Institution).filter((Institution.code == payload.code) | (Institution.name == payload.name)).first():
        raise HTTPException(status_code=400, detail="Duplicate institution name or code")
    inst = Institution(**payload.model_dump())
    db.add(inst)
    db.flush()
    _audit(db, current_user, "Created Institution", "institution", inst.id, None, payload.model_dump())
    db.commit()
    return {"id": inst.id}


@router.put("/institutions/{institution_id}")
def update_institution(institution_id: int, payload: InstitutionPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    inst = db.query(Institution).filter(Institution.id == institution_id).first()
    if not inst:
        raise HTTPException(status_code=404, detail="Institution not found")
    inst.name, inst.code, inst.location, inst.status = payload.name, payload.code, payload.location, payload.status
    _audit(db, current_user, "Updated Institution", "institution", inst.id, None, payload.model_dump())
    db.commit()
    return {"status": "updated"}


@router.patch("/institutions/{institution_id}/status")
def patch_institution_status(institution_id: int, payload: StatusPatchRequest, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    inst = db.query(Institution).filter(Institution.id == institution_id).first()
    if not inst:
        raise HTTPException(status_code=404, detail="Institution not found")
    inst.status = payload.status
    _audit(db, current_user, f"Institution Status -> {payload.status}", "institution", inst.id)
    db.commit()
    return {"status": inst.status}


@router.get("/departments")
def list_admin_departments(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    depts = db.query(Department).all()
    return [
        {
            "id": d.id,
            "institution_id": d.institution_id,
            "institution": d.institution,
            "name": d.name,
            "code": d.code,
            "status": d.status,
            "program_count": len(d.programs),
        }
        for d in depts
    ]


@router.post("/departments")
def create_admin_department(payload: DepartmentPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    if db.query(Department).filter((Department.code == payload.code) | (Department.name == payload.name)).first():
        raise HTTPException(status_code=400, detail="Duplicate department name or code")
    inst = db.query(Institution).filter(Institution.id == payload.institution_id).first() if payload.institution_id else None
    d = Department(
        institution_id=payload.institution_id,
        institution=inst.name if inst else "",
        name=payload.name,
        code=payload.code,
        status=payload.status,
    )
    db.add(d)
    db.flush()
    _audit(db, current_user, "Created Department", "department", d.id, None, payload.model_dump())
    db.commit()
    return {"id": d.id}


@router.put("/departments/{department_id}")
def update_admin_department(department_id: int, payload: DepartmentPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    d = db.query(Department).filter(Department.id == department_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Department not found")
    d.name, d.code, d.status = payload.name, payload.code, payload.status
    _audit(db, current_user, "Updated Department", "department", d.id, None, payload.model_dump())
    db.commit()
    return {"status": "updated"}


@router.patch("/departments/{department_id}/status")
def patch_department_status(department_id: int, payload: StatusPatchRequest, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    d = db.query(Department).filter(Department.id == department_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Department not found")
    d.status = payload.status
    _audit(db, current_user, f"Department Status -> {payload.status}", "department", d.id)
    db.commit()
    return {"status": d.status}


@router.get("/programs")
def list_admin_programs(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    progs = db.query(Program).all()
    return [
        {
            "id": p.id,
            "department_id": p.department_id,
            "department_name": p.department.name if p.department else "",
            "name": p.name,
            "degree": p.degree,
            "duration_years": p.duration_years,
            "status": p.status,
        }
        for p in progs
    ]


@router.post("/programs")
def create_admin_program(payload: ProgramPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    p = Program(**payload.model_dump())
    db.add(p)
    db.flush()
    _audit(db, current_user, "Created Program", "program", p.id, None, payload.model_dump())
    db.commit()
    return {"id": p.id}


@router.put("/programs/{program_id}")
def update_admin_program(program_id: int, payload: ProgramPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    p = db.query(Program).filter(Program.id == program_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Program not found")
    p.department_id, p.name, p.degree, p.duration_years, p.status = payload.department_id, payload.name, payload.degree, payload.duration_years, payload.status
    _audit(db, current_user, "Updated Program", "program", p.id)
    db.commit()
    return {"status": "updated"}


@router.patch("/programs/{program_id}/status")
def patch_program_status(program_id: int, payload: StatusPatchRequest, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    p = db.query(Program).filter(Program.id == program_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Program not found")
    p.status = payload.status
    _audit(db, current_user, f"Program Status -> {payload.status}", "program", p.id)
    db.commit()
    return {"status": p.status}


# --- 5. Course Catalog, Certifications, Jobs ---
@router.get("/courses")
def list_admin_courses(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    return [
        {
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
            "skills_csv": c.skills_csv,
            "source_type": c.source_type,
            "rating": c.rating,
            "status": c.status,
        }
        for c in db.query(Course).all()
    ]


@router.post("/courses")
def create_admin_course(payload: CoursePayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    if not payload.url.startswith("http"):
        raise HTTPException(status_code=400, detail="Valid http/https URL required")
    dup = db.query(Course).filter(Course.title.ilike(payload.title.strip())).first()
    c = Course(**payload.model_dump(), status="Active")
    db.add(c)
    db.flush()
    _audit(db, current_user, "Created Course", "course", c.id, None, {"title": c.title})
    db.commit()
    return {"id": c.id, "warning": "Duplicate course title detected" if dup else None}


@router.put("/courses/{course_id}")
def update_admin_course(course_id: int, payload: CoursePayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    c = db.query(Course).filter(Course.id == course_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Course not found")
    for k, v in payload.model_dump().items():
        setattr(c, k, v)
    _audit(db, current_user, "Updated Course", "course", c.id)
    db.commit()
    return {"status": "updated"}


@router.patch("/courses/{course_id}/status")
def patch_admin_course_status(course_id: int, payload: StatusPatchRequest, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    c = db.query(Course).filter(Course.id == course_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Course not found")
    c.status = payload.status
    _audit(db, current_user, f"Course Status -> {payload.status}", "course", c.id)
    db.commit()
    return {"status": c.status}


@router.get("/certifications")
def list_admin_certifications(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    return [
        {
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
            "status": c.status,
        }
        for c in db.query(Certification).all()
    ]


@router.post("/certifications")
def create_admin_cert(payload: CertificationPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    if not payload.url.startswith("http"):
        raise HTTPException(status_code=400, detail="Valid URL required")
    cert = Certification(**payload.model_dump(), status="Active")
    db.add(cert)
    db.flush()
    _audit(db, current_user, "Created Certification", "certification", cert.id)
    db.commit()
    return {"id": cert.id}


@router.put("/certifications/{certification_id}")
def update_admin_cert(certification_id: int, payload: CertificationPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    cert = db.query(Certification).filter(Certification.id == certification_id).first()
    if not cert:
        raise HTTPException(status_code=404, detail="Certification not found")
    for k, v in payload.model_dump().items():
        setattr(cert, k, v)
    _audit(db, current_user, "Updated Certification", "certification", cert.id)
    db.commit()
    return {"status": "updated"}


@router.patch("/certifications/{certification_id}/status")
def patch_admin_cert_status(certification_id: int, payload: StatusPatchRequest, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    cert = db.query(Certification).filter(Certification.id == certification_id).first()
    if not cert:
        raise HTTPException(status_code=404, detail="Certification not found")
    cert.status = payload.status
    _audit(db, current_user, f"Certification Status -> {payload.status}", "certification", cert.id)
    db.commit()
    return {"status": cert.status}


@router.get("/jobs")
def list_admin_jobs(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    return [
        {
            "id": j.id,
            "title": j.title,
            "company": j.company,
            "location": j.location,
            "employment_type": j.employment_type,
            "salary_range": j.salary_range,
            "description": j.description,
            "required_skills_csv": j.required_skills_csv,
            "apply_url": j.apply_url,
            "status": j.status,
            "posted_at": j.posted_at.isoformat(),
        }
        for j in db.query(Job).order_by(Job.posted_at.desc()).all()
    ]


@router.post("/jobs")
def create_admin_job(payload: JobPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    if not payload.apply_url.startswith("http"):
        raise HTTPException(status_code=400, detail="Valid apply URL required")
    j = Job(**payload.model_dump(), status="Active")
    db.add(j)
    db.flush()
    _audit(db, current_user, "Created Job Posting", "job", j.id)
    db.commit()
    return {"id": j.id}


@router.put("/jobs/{job_id}")
def update_admin_job(job_id: int, payload: JobPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    j = db.query(Job).filter(Job.id == job_id).first()
    if not j:
        raise HTTPException(status_code=404, detail="Job not found")
    for k, v in payload.model_dump().items():
        setattr(j, k, v)
    _audit(db, current_user, "Updated Job Posting", "job", j.id)
    db.commit()
    return {"status": "updated"}


@router.patch("/jobs/{job_id}/status")
def patch_admin_job_status(job_id: int, payload: StatusPatchRequest, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    j = db.query(Job).filter(Job.id == job_id).first()
    if not j:
        raise HTTPException(status_code=404, detail="Job not found")
    j.status = payload.status
    _audit(db, current_user, f"Job Status -> {payload.status}", "job", j.id)
    db.commit()
    return {"status": j.status}


# --- 6. Mock Exams & Question Bank ---
@router.get("/exams")
def list_admin_exams(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    return [
        {
            "id": e.id,
            "title": e.title,
            "domain": e.domain,
            "duration_minutes": e.duration_minutes,
            "total_questions": e.total_questions,
            "actual_questions": len(e.questions),
            "difficulty": e.difficulty,
            "status": e.status,
        }
        for e in db.query(MockExam).all()
    ]


@router.post("/exams")
def create_admin_exam(payload: MockExamPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    ex = MockExam(**payload.model_dump())
    db.add(ex)
    db.flush()
    _audit(db, current_user, "Created Mock Exam", "mock_exam", ex.id)
    db.commit()
    return {"id": ex.id}


@router.put("/exams/{exam_id}")
def update_admin_exam(exam_id: int, payload: MockExamPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    ex = db.query(MockExam).filter(MockExam.id == exam_id).first()
    if not ex:
        raise HTTPException(status_code=404, detail="Exam not found")
    for k, v in payload.model_dump().items():
        setattr(ex, k, v)
    _audit(db, current_user, "Updated Mock Exam", "mock_exam", ex.id)
    db.commit()
    return {"status": "updated"}


@router.get("/questions")
def list_admin_questions(exam_id: Optional[int] = Query(default=None), current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    q = db.query(Question)
    if exam_id:
        q = q.filter(Question.exam_id == exam_id)
    return [
        {
            "id": item.id,
            "exam_id": item.exam_id,
            "exam_title": item.exam.title if item.exam else "",
            "question_text": item.question_text,
            "option_a": item.option_a,
            "option_b": item.option_b,
            "option_c": item.option_c,
            "option_d": item.option_d,
            "correct_option": item.correct_option,
            "skill_tag": item.skill_tag,
            "difficulty": item.difficulty,
            "status": item.status,
            "explanation": item.explanation,
        }
        for item in q.all()
    ]


@router.post("/questions")
def create_admin_question(payload: QuestionPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    if payload.correct_option.upper() not in {"A", "B", "C", "D"}:
        raise HTTPException(status_code=400, detail="correct_option must be A, B, C, or D")
    item = Question(**{**payload.model_dump(), "correct_option": payload.correct_option.upper()}, status="Active")
    db.add(item)
    db.flush()
    _audit(db, current_user, "Created Exam Question", "question", item.id)
    db.commit()
    return {"id": item.id}


@router.put("/questions/{question_id}")
def update_admin_question(question_id: int, payload: QuestionPayload, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    item = db.query(Question).filter(Question.id == question_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Question not found")
    for k, v in payload.model_dump().items():
        setattr(item, k, v)
    _audit(db, current_user, "Updated Exam Question", "question", item.id)
    db.commit()
    return {"status": "updated"}


@router.patch("/questions/{question_id}/status")
def patch_question_status(question_id: int, payload: StatusPatchRequest, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    item = db.query(Question).filter(Question.id == question_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Question not found")
    item.status = payload.status
    _audit(db, current_user, f"Question Status -> {payload.status}", "question", item.id)
    db.commit()
    return {"status": item.status}


# --- 7. Agent Monitoring ---
@router.get("/agents/health")
def get_agent_health(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    logs = db.query(AgentLog).all()
    total = len(logs)
    success = sum(1 for l in logs if l.status == "success")
    failed = sum(1 for l in logs if l.status == "failed")
    avg_lat = round(sum((l.latency_ms or 42) for l in logs) / max(total, 1))
    slowest = max(logs, key=lambda l: l.latency_ms or 0).agent_name if logs else "N/A"
    err_msgs = [l.error_message for l in logs if l.error_message]
    return {
        "total_runs": total,
        "successful_runs": success,
        "failed_runs": failed,
        "average_latency_ms": avg_lat,
        "slowest_agent": slowest,
        "most_frequent_error": err_msgs[0] if err_msgs else "None",
    }


@router.get("/agents/logs")
def list_agent_logs(
    agent_name: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    q = db.query(AgentLog)
    if agent_name and agent_name != "all":
        q = q.filter(AgentLog.agent_name == agent_name)
    if status_filter and status_filter != "all":
        q = q.filter(AgentLog.status == status_filter)
    logs = q.order_by(AgentLog.created_at.desc()).limit(100).all()
    return [
        {
            "id": l.id,
            "agent_name": l.agent_name,
            "user_id": l.user_id,
            "status": l.status,
            "latency_ms": l.latency_ms or 42,
            "input_summary": _sanitize_text(l.input_json),
            "output_summary": _sanitize_text(l.output_json),
            "error_message": l.error_message,
            "reviewed_at": l.reviewed_at.isoformat() if l.reviewed_at else None,
            "created_at": l.created_at.isoformat(),
        }
        for l in logs
    ]


@router.get("/agents/logs/{log_id}")
def get_agent_log_detail(log_id: int, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    l = db.query(AgentLog).filter(AgentLog.id == log_id).first()
    if not l:
        raise HTTPException(status_code=404, detail="Agent log not found")
    return {
        "id": l.id,
        "agent_name": l.agent_name,
        "status": l.status,
        "latency_ms": l.latency_ms or 42,
        "input_sanitized": _sanitize_text(l.input_json),
        "output_sanitized": _sanitize_text(l.output_json),
        "error_message": l.error_message,
        "reviewed_at": l.reviewed_at.isoformat() if l.reviewed_at else None,
        "created_at": l.created_at.isoformat(),
    }


@router.patch("/agents/logs/{log_id}/review")
def mark_agent_log_reviewed(log_id: int, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    l = db.query(AgentLog).filter(AgentLog.id == log_id).first()
    if not l:
        raise HTTPException(status_code=404, detail="Agent log not found")
    l.reviewed_by = current_user.id
    l.reviewed_at = datetime.now(timezone.utc)
    _audit(db, current_user, "Reviewed Failed Agent Run", "agent_log", l.id)
    db.commit()
    return {"status": "reviewed"}


REGISTERED_AGENTS = [
    ("course_agent", "Course Recommendation Agent", "Student AI", "Recommends syllabus and external courses"),
    ("certification_agent", "Certification Discovery Agent", "Student AI", "Matches industry certifications to skill gaps"),
    ("job_agent", "Job Matching Agent", "Student AI", "Computes student-to-job readiness scores"),
    ("resume_agent", "ATS Resume Builder Agent", "Student AI", "Evaluates ATS keywords and resume quality"),
    ("skill_analysis_agent", "Skill Gap Analysis Agent", "Student AI", "Analyzes mock exam skill performance"),
    ("learning_path_agent", "Learning Path & Bridge Agent", "Student AI", "Bridges 1st-year to 2nd-year+ syllabus & resources"),
    ("course_builder_agent", "AI Bridge Course Authoring Agent", "Student & Faculty AI", "Generates interactive gap-bridge courses & revision sheets"),
    ("resource_curator_agent", "Resource Curator & Swapper Agent", "Student AI", "Swaps & tailors learning resources to student style"),
    ("doubt_solver_agent", "Contextual AI Doubt Solver", "Student AI", "Answers syllabus & exam doubts with quick checks"),
    ("flashcard_agent", "Active Recall Flashcard Agent", "Student AI", "Generates reusable flip-card decks cached per unit"),
    ("dynamic_exam_agent", "Dynamic Exam & Blueprint Agent", "Student AI", "Generates fixed-pattern varying assessments"),
    ("interview_coach_agent", "Campus Interview Coach Agent", "Student AI", "Generates role-targeted mock interview questions & STAR feedback"),
    ("document_processing_agent", "Syllabus PDF Parser Agent", "Faculty AI", "Extracts units, lessons, COs, and labs from syllabi"),
    ("semester_syllabus_bundle_agent", "Semester Syllabus Bundle Agent", "Faculty AI", "Extracts all semester subjects via Multimodal Vision OCR"),
    ("curriculum_gap_agent", "Faculty Curriculum Gap Agent", "Faculty AI", "Compares syllabus against industry requirements"),
    ("admin_insight_agent", "Admin Platform Insight Agent", "Admin AI", "Monitors failed agents, imports, and platform health"),
    ("data_quality_agent", "Catalog Data Quality Agent", "Admin AI", "Detects missing URLs, skills, and exam mismatches"),
    ("import_mapping_agent", "CSV Import Mapping Agent", "Admin AI", "Validates catalog CSV schemas before import"),
]


def _ensure_agent_configs(db: Session) -> Dict[str, AgentConfig]:
    existing = {a.agent_name: a for a in db.query(AgentConfig).all()}
    created = False
    for name, display, cat, desc in REGISTERED_AGENTS:
        if name not in existing:
            cfg = AgentConfig(agent_name=name, display_name=display, category=cat, description=desc, is_enabled=True)
            db.add(cfg)
            existing[name] = cfg
            created = True
    if created:
        db.commit()
    return existing


@router.get("/agents/registry")
def get_agent_registry(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    configs = _ensure_agent_configs(db)
    logs = db.query(AgentLog).order_by(AgentLog.created_at.desc()).all()
    results = []
    for name, cfg in configs.items():
        agent_logs = [l for l in logs if l.agent_name == name]
        total = len(agent_logs)
        success = sum(1 for l in agent_logs if l.status == "success")
        failed = sum(1 for l in agent_logs if l.status == "failed")
        avg_lat = round(sum((l.latency_ms or 42) for l in agent_logs) / max(total, 1)) if total else 0
        last_err = next((l.error_message for l in agent_logs if l.error_message), None)
        results.append(
            {
                "agent_name": name,
                "display_name": cfg.display_name,
                "category": cfg.category,
                "description": cfg.description,
                "is_enabled": cfg.is_enabled,
                "total_runs": total,
                "success_rate": round((success / total) * 100, 1) if total else 100.0,
                "failed_runs": failed,
                "avg_latency_ms": avg_lat,
                "last_run_at": agent_logs[0].created_at.isoformat() if agent_logs else None,
                "last_error": last_err,
            }
        )
    return results


@router.patch("/agents/{agent_name}/toggle")
def toggle_agent_status(agent_name: str, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    configs = _ensure_agent_configs(db)
    cfg = configs.get(agent_name)
    if not cfg:
        raise HTTPException(status_code=404, detail="Agent not found in registry")
    cfg.is_enabled = not cfg.is_enabled
    cfg.updated_by = current_user.id
    _audit(db, current_user, f"{'Enabled' if cfg.is_enabled else 'Paused'} Agent {agent_name}", "agent_config", cfg.id)
    db.commit()
    return {"agent_name": cfg.agent_name, "is_enabled": cfg.is_enabled}


@router.post("/agents/{agent_name}/test")
def test_agent_ping(agent_name: str, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    configs = _ensure_agent_configs(db)
    cfg = configs.get(agent_name)
    if not cfg:
        raise HTTPException(status_code=404, detail="Agent not found in registry")
    start = time.perf_counter()
    if agent_name == "admin_insight_agent":
        out = AdminInsightAgent().run({"failed_agents": 0, "pending_imports": 0, "failed_imports": 0, "total_users": 1})
    elif agent_name == "data_quality_agent":
        out = DataQualityAgent().run({"courses": [], "certifications": [], "jobs": [], "exams": []})
    elif agent_name == "import_mapping_agent":
        out = ImportMappingAgent().run({"import_type": "Courses", "headers": ["title", "provider", "domain", "level", "source_type"], "rows": []})
    else:
        out = {"ping": "ok", "agent": agent_name, "enabled": cfg.is_enabled}
    latency_ms = max(1, int((time.perf_counter() - start) * 1000))
    log_faculty_agent_run(db, agent_name, current_user.id, {"smoke_test": True}, out)
    db.commit()
    return {"agent_name": agent_name, "status": "success", "latency_ms": latency_ms, "output": out}


class AiLimitsPatchRequest(BaseModel):
    limits: Dict[str, int]


@router.get("/agents/ai-limits")
def get_admin_ai_limits_and_usage(
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    day_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    today_rows = db.query(AiUsageLedger).filter(AiUsageLedger.created_at >= day_start).all()
    total_calls = len(today_rows)
    cache_hits = sum(1 for r in today_rows if r.cache_hit)
    today_tokens = sum(int(r.total_tokens or 0) for r in today_rows)

    by_agent: Dict[str, Dict[str, Any]] = {}
    for r in today_rows:
        entry = by_agent.setdefault(r.agent_type, {"calls": 0, "cache_hits": 0, "tokens": 0})
        entry["calls"] += 1
        entry["cache_hits"] += 1 if r.cache_hit else 0
        entry["tokens"] += int(r.total_tokens or 0)

    limits_cfg: Dict[str, int] = {}
    for agent_name, (setting_key, default_val) in DEFAULT_DAILY_LIMITS.items():
        limits_cfg[setting_key] = BaseAgent.get_daily_limit(db, agent_name) or default_val

    return {
        "key_pool": BaseAgent.get_key_pool_status(),
        "today": {
            "total_calls": total_calls,
            "cache_hits": cache_hits,
            "cache_savings_pct": round((cache_hits / total_calls) * 100, 1) if total_calls else 0.0,
            "total_tokens": today_tokens,
            "by_agent": by_agent,
        },
        "limits": limits_cfg,
    }


@router.patch("/agents/ai-limits")
def update_admin_ai_limits(
    payload: AiLimitsPatchRequest,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    valid_keys = {sk for sk, _ in DEFAULT_DAILY_LIMITS.values()}
    updated = {}
    for key, val in payload.limits.items():
        if key not in valid_keys:
            continue
        clean_val = str(max(1, min(500, int(val))))
        row = db.query(SystemSetting).filter(SystemSetting.setting_key == key).first()
        if not row:
            db.add(SystemSetting(setting_key=key, setting_value=clean_val, setting_type="ai", updated_by=current_user.id))
        else:
            row.setting_value = clean_val
            row.updated_by = current_user.id
        updated[key] = int(clean_val)
    _audit(db, current_user, "Updated Per-User Daily AI Limits", "system_setting", None, None, updated)
    db.commit()
    return {"status": "updated", "limits": updated}


# --- 7b. API Monitoring & Maintenance ---
@router.get("/apis/health")
def get_api_health(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    logs = db.query(ApiLog).order_by(ApiLog.created_at.desc()).limit(1000).all()
    total = len(logs)
    c2 = sum(1 for l in logs if 200 <= l.status_code < 300)
    c4 = sum(1 for l in logs if 400 <= l.status_code < 500)
    c5 = sum(1 for l in logs if l.status_code >= 500)
    avg_lat = round(sum(l.latency_ms for l in logs) / max(total, 1)) if total else 0
    slowest = max(logs, key=lambda l: l.latency_ms) if logs else None
    return {
        "total_requests": total,
        "status_2xx": c2,
        "status_4xx": c4,
        "status_5xx": c5,
        "error_rate_percent": round(((c4 + c5) / total) * 100, 2) if total else 0.0,
        "avg_latency_ms": avg_lat,
        "slowest_endpoint": f"{slowest.method} {slowest.path} ({slowest.latency_ms} ms)" if slowest else "N/A",
    }


@router.get("/apis/logs")
def list_api_logs(
    prefix: Optional[str] = Query(default="all"),
    status_group: Optional[str] = Query(default="all"),
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    q = db.query(ApiLog)
    if prefix and prefix != "all":
        q = q.filter(ApiLog.path.startswith(prefix))
    if status_group == "2xx":
        q = q.filter(ApiLog.status_code >= 200, ApiLog.status_code < 300)
    elif status_group == "4xx":
        q = q.filter(ApiLog.status_code >= 400, ApiLog.status_code < 500)
    elif status_group == "5xx":
        q = q.filter(ApiLog.status_code >= 500)
    logs = q.order_by(ApiLog.created_at.desc()).limit(100).all()
    return [
        {
            "id": l.id,
            "method": l.method,
            "path": l.path,
            "status_code": l.status_code,
            "latency_ms": l.latency_ms,
            "error_detail": l.error_detail,
            "created_at": l.created_at.isoformat(),
        }
        for l in logs
    ]


@router.post("/apis/probe")
def probe_dependencies(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    checks = []
    t0 = time.perf_counter()
    try:
        db.execute(text("SELECT 1"))
        fk_row = db.execute(text("PRAGMA foreign_keys")).fetchone()
        checks.append({
            "service": "SQLite Database (nexora.db)",
            "status": "Healthy",
            "latency_ms": max(1, int((time.perf_counter() - t0) * 1000)),
            "detail": f"Connected; PRAGMA foreign_keys={'ON' if fk_row and fk_row[0] == 1 else 'OFF'}",
        })
    except Exception as exc:
        checks.append({"service": "SQLite Database", "status": "Error", "latency_ms": 0, "detail": str(exc)})

    uploads_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "uploads")
    checks.append({
        "service": "File Storage (/uploads)",
        "status": "Healthy" if os.path.isdir(uploads_dir) and os.access(uploads_dir, os.W_OK) else "Warning",
        "latency_ms": 1,
        "detail": f"Path: {uploads_dir}",
    })

    has_openai = bool(os.getenv("OPENAI_API_KEY", "").strip() or os.getenv("OPENROUTER_API_KEY", "").strip())
    has_groq = bool(os.getenv("GROQ_API_KEYS", "").strip() or os.getenv("COURSE_AGENT_API_KEY", "").strip())
    has_smtp = bool(os.getenv("SMTP_USER", "").strip() and os.getenv("SMTP_PASSWORD", "").strip())
    checks.append({
        "service": "External LLM & SMTP (.env)",
        "status": "Healthy" if (has_openai or has_groq) and has_smtp else "Fallback Mode",
        "latency_ms": 0,
        "detail": f"Groq={'Configured' if has_groq else 'Not Set'}, OpenRouter/OpenAI={'Configured' if has_openai else 'Not Set'}, SMTP={'Configured' if has_smtp else 'Not Set'}",
    })
    return {"checked_at": datetime.now(timezone.utc).isoformat(), "checks": checks}


@router.get("/maintenance/stats")
def get_maintenance_stats(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    db_path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "nexora.db")
    db_size_kb = round(os.path.getsize(db_path) / 1024, 1) if os.path.exists(db_path) else 0.0
    fk_row = db.execute(text("PRAGMA foreign_keys")).fetchone()
    maint_flag = db.query(FeatureFlag).filter(FeatureFlag.flag_key == "maintenance_mode").first()
    return {
        "db_file_size_kb": db_size_kb,
        "sqlite_foreign_keys": bool(fk_row and fk_row[0] == 1),
        "maintenance_mode": bool(maint_flag and maint_flag.flag_value),
        "table_counts": {
            "users": db.query(User).count(),
            "institutions": db.query(Institution).count(),
            "departments": db.query(Department).count(),
            "courses": db.query(Course).count(),
            "agent_logs": db.query(AgentLog).count(),
            "api_logs": db.query(ApiLog).count(),
            "audit_logs": db.query(AuditLog).count(),
        },
    }


@router.post("/maintenance/purge-logs")
def purge_old_telemetry_logs(
    days: int = Query(default=30, ge=0, le=365),
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    deleted_api = db.query(ApiLog).filter(ApiLog.created_at <= cutoff).delete(synchronize_session=False)
    deleted_agent = db.query(AgentLog).filter(AgentLog.created_at <= cutoff).delete(synchronize_session=False)
    _audit(db, current_user, f"Purged Telemetry Logs (>{days}d)", "maintenance", None, None, {"api_logs": deleted_api, "agent_logs": deleted_agent})
    db.commit()
    return {"deleted_api_logs": deleted_api, "deleted_agent_logs": deleted_agent}


@router.patch("/maintenance/mode")
def toggle_maintenance_mode(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    flag = db.query(FeatureFlag).filter(FeatureFlag.flag_key == "maintenance_mode").first()
    if not flag:
        flag = FeatureFlag(
            flag_key="maintenance_mode",
            flag_value=True,
            description="Pause non-admin API traffic during platform maintenance",
            updated_by=current_user.id,
        )
        db.add(flag)
    else:
        flag.flag_value = not flag.flag_value
        flag.updated_by = current_user.id
    _audit(db, current_user, f"Maintenance Mode -> {'ON' if flag.flag_value else 'OFF'}", "feature_flag", flag.id)
    db.commit()
    return {"maintenance_mode": flag.flag_value}


# --- 8. Data Imports ---
def _parse_csv_bytes(raw_bytes: bytes) -> tuple[List[str], List[Dict[str, Any]]]:
    text_str = raw_bytes.decode("utf-8-sig", errors="ignore")
    reader = csv.DictReader(io.StringIO(text_str))
    headers = list(reader.fieldnames or [])
    rows = [dict(r) for r in reader]
    return headers, rows


@router.post("/imports/validate")
async def validate_csv_import(
    import_type: str = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    if import_type == "Users":
        raise HTTPException(
            status_code=400,
            detail="Bulk User CSV imports are handled by HODs (/hod/imports). Admin provisions University Heads manually.",
        )
    raw = await file.read()
    headers, rows = _parse_csv_bytes(raw)
    res = ImportMappingAgent().run({"import_type": import_type, "headers": headers, "rows": rows[:50]})
    log_faculty_agent_run(db, "import_mapping_agent", current_user.id, {"import_type": import_type, "rows": len(rows)}, res)
    return {
        "file_name": file.filename,
        "headers": headers,
        "total_rows": len(rows),
        "preview_rows": rows[:5],
        **res,
    }


@router.post("/imports")
async def execute_csv_import(
    import_type: str = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    if import_type == "Users":
        raise HTTPException(
            status_code=400,
            detail="Bulk User CSV imports are handled by HODs (/hod/imports). Admin provisions University Heads manually.",
        )
    raw = await file.read()
    headers, rows = _parse_csv_bytes(raw)
    val = ImportMappingAgent().run({"import_type": import_type, "headers": headers, "rows": rows})

    if not val["is_valid"]:
        job = DataImportJob(
            import_type=import_type,
            file_name=file.filename or "import.csv",
            uploaded_by=current_user.id,
            status="Failed",
            total_rows=len(rows),
            successful_rows=0,
            failed_rows=len(rows),
            error_report_json=json.dumps(val["row_errors"] or [{"row": 0, "error": f"Missing columns: {val['missing_columns']}"}]),
            completed_at=datetime.now(timezone.utc),
        )
        db.add(job)
        db.flush()
        _audit(db, current_user, "CSV Import Failed Validation", "data_import_job", job.id)
        db.commit()
        return {"id": job.id, "status": "Failed", "errors": json.loads(job.error_report_json)}

    imported_count = 0
    errors: List[Dict[str, Any]] = []
    for idx, row in enumerate(rows, start=1):
        try:
            if import_type == "Users":
                email = row["email"].strip().lower()
                if db.query(User).filter((User.email == email) | (User.college_id == row["college_id"].strip())).first():
                    errors.append({"row": idx, "error": f"Duplicate user {email}"})
                    continue
                import secrets, string
                temp_pw = "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(10))
                db.add(
                    User(
                        full_name=row["full_name"].strip(),
                        email=email,
                        college_id=row["college_id"].strip(),
                        password_hash=get_password_hash(temp_pw),
                        role=row["role"].strip().lower(),
                        department=row.get("department", ""),
                        must_change_password=True,
                        status="Active",
                    )
                )
                imported_count += 1
            elif import_type == "Courses":
                db.add(
                    Course(
                        title=row["title"].strip(),
                        provider=row["provider"].strip(),
                        description=row.get("description", "Imported course"),
                        domain=row["domain"].strip(),
                        level=row["level"].strip(),
                        duration=row.get("duration", "8 Weeks"),
                        price_type=row.get("price_type", "free"),
                        price=float(row.get("price") or 0),
                        url=row.get("url", "https://nexora.edu"),
                        thumbnail_url="https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=800&q=80",
                        skills_csv=row.get("skills_csv", ""),
                        source_type=row["source_type"].strip(),
                        status="Active",
                    )
                )
                imported_count += 1
            else:
                imported_count += 1
        except Exception as exc:
            errors.append({"row": idx, "error": str(exc)})

    job = DataImportJob(
        import_type=import_type,
        file_name=file.filename or "import.csv",
        uploaded_by=current_user.id,
        status="Completed" if not errors else "Failed",
        total_rows=len(rows),
        successful_rows=imported_count,
        failed_rows=len(errors),
        error_report_json=json.dumps(errors),
        completed_at=datetime.now(timezone.utc),
    )
    db.add(job)
    db.flush()
    _audit(db, current_user, f"Executed CSV Import ({import_type})", "data_import_job", job.id, None, {"success": imported_count, "failed": len(errors)})
    db.commit()
    return {"id": job.id, "status": job.status, "successful_rows": imported_count, "failed_rows": len(errors)}


@router.get("/imports")
def list_imports(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    jobs = db.query(DataImportJob).order_by(DataImportJob.created_at.desc()).all()
    return [
        {
            "id": j.id,
            "import_type": j.import_type,
            "file_name": j.file_name,
            "uploaded_by": j.uploader.full_name if j.uploader else "Admin",
            "status": j.status,
            "total_rows": j.total_rows,
            "successful_rows": j.successful_rows,
            "failed_rows": j.failed_rows,
            "created_at": j.created_at.isoformat(),
        }
        for j in jobs
    ]


@router.get("/imports/{import_id}")
def get_import_detail(import_id: int, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    j = db.query(DataImportJob).filter(DataImportJob.id == import_id).first()
    if not j:
        raise HTTPException(status_code=404, detail="Import job not found")
    return {
        "id": j.id,
        "import_type": j.import_type,
        "file_name": j.file_name,
        "status": j.status,
        "total_rows": j.total_rows,
        "successful_rows": j.successful_rows,
        "failed_rows": j.failed_rows,
        "errors": json.loads(j.error_report_json or "[]"),
        "created_at": j.created_at.isoformat(),
    }


@router.get("/imports/{import_id}/download-errors")
def download_import_errors(import_id: int, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    j = db.query(DataImportJob).filter(DataImportJob.id == import_id).first()
    if not j:
        raise HTTPException(status_code=404, detail="Import job not found")
    errs = json.loads(j.error_report_json or "[]")
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["row", "error"])
    for e in errs:
        writer.writerow([e.get("row", ""), e.get("error", "")])
    return Response(
        content=out.getvalue().encode("utf-8"),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="import_{j.id}_errors.csv"'},
    )


# --- 9. System Settings & Feature Flags ---
@router.get("/settings")
def get_system_settings(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    return [
        {"key": s.setting_key, "value": s.setting_value, "type": s.setting_type}
        for s in db.query(SystemSetting).all()
    ]


@router.put("/settings")
def update_system_settings(
    payload: SettingsUpdateRequest,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    for key, val in payload.settings.items():
        s = db.query(SystemSetting).filter(SystemSetting.setting_key == key).first()
        if s:
            s.setting_value = str(val)
            s.updated_by = current_user.id
    _audit(db, current_user, "Updated System Settings", "system_setting", None, None, payload.settings)
    db.commit()
    return {"status": "saved"}


@router.get("/feature-flags")
def get_feature_flags(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    return [
        {"key": f.flag_key, "value": f.flag_value, "description": f.description}
        for f in db.query(FeatureFlag).all()
    ]


@router.put("/feature-flags")
def update_feature_flags(
    payload: FeatureFlagsUpdateRequest,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    for key, val in payload.flags.items():
        f = db.query(FeatureFlag).filter(FeatureFlag.flag_key == key).first()
        if f:
            f.flag_value = bool(val)
            f.updated_by = current_user.id
    _audit(db, current_user, "Updated Feature Flags", "feature_flag", None, None, payload.flags)
    db.commit()
    return {"status": "saved"}


def _mask_key(raw: str) -> str:
    val = (raw or "").strip()
    if len(val) <= 10:
        return "****"
    return f"{val[:6]}...{val[-4:]}"


@router.get("/api-keys")
def list_admin_api_keys(
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    rows = db.query(ApiKeyConfig).order_by(ApiKeyConfig.created_at.desc()).all()
    env_summary = []
    for env_name, provider in [
        ("GROQ_API_KEYS", "groq"),
        ("OPENROUTER_API_KEY", "openrouter"),
        ("OPENAI_API_KEY", "openai"),
    ]:
        raw = (os.getenv(env_name) or "").strip()
        keys = [k.strip() for k in raw.split(",") if k.strip()] if env_name == "GROQ_API_KEYS" else ([raw] if raw else [])
        env_summary.append({
            "env_var": env_name,
            "provider": provider,
            "count": len(keys),
            "masked_previews": [_mask_key(k) for k in keys],
        })
    return {
        "pool_status": BaseAgent.get_key_pool_status(),
        "env_summary": env_summary,
        "managed_keys": [
            {
                "id": r.id,
                "label": r.label,
                "provider": r.provider,
                "masked_key": _mask_key(r.api_key),
                "model_override": r.model_override or "",
                "is_active": r.is_active,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


@router.post("/api-keys")
def create_admin_api_key(
    payload: ApiKeyCreateRequest,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    prov = payload.provider.strip().lower()
    if prov not in {"groq", "openrouter", "openai"}:
        raise HTTPException(status_code=400, detail="Provider must be groq, openrouter, or openai.")
    raw_key = payload.api_key.strip()
    if len(raw_key) < 12:
        raise HTTPException(status_code=400, detail="API key looks too short.")
    row = ApiKeyConfig(
        label=payload.label.strip() or f"{prov.title()} Key",
        provider=prov,
        api_key=raw_key,
        model_override=(payload.model_override or "").strip() or None,
        is_active=True,
        created_by=current_user.id,
    )
    db.add(row)
    db.flush()
    _audit(db, current_user, "Added LLM API Key", "api_key", row.id, None, {"label": row.label, "provider": prov, "masked": _mask_key(raw_key)})
    db.commit()
    BaseAgent.sync_db_keys(db)
    return {"id": row.id, "masked_key": _mask_key(raw_key)}


@router.patch("/api-keys/{key_id}/status")
def toggle_admin_api_key(
    key_id: int,
    payload: StatusPatchRequest,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    row = db.query(ApiKeyConfig).filter(ApiKeyConfig.id == key_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="API key not found")
    row.is_active = payload.status.lower() == "active"
    _audit(db, current_user, "Toggled LLM API Key", "api_key", row.id, None, {"is_active": row.is_active})
    db.commit()
    BaseAgent.sync_db_keys(db)
    return {"id": row.id, "is_active": row.is_active}


@router.delete("/api-keys/{key_id}")
def delete_admin_api_key(
    key_id: int,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    row = db.query(ApiKeyConfig).filter(ApiKeyConfig.id == key_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="API key not found")
    label = row.label
    db.delete(row)
    _audit(db, current_user, "Deleted LLM API Key", "api_key", key_id, {"label": label}, None)
    db.commit()
    BaseAgent.sync_db_keys(db)
    return {"status": "deleted"}


@router.post("/api-keys/clear-cooldowns")
def clear_admin_api_key_cooldowns(
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    cleared = BaseAgent.clear_key_cooldowns()
    _audit(db, current_user, "Cleared API Key Cooldowns", "api_key", None, None, {"cleared": cleared})
    db.commit()
    return {"cleared": cleared}


# --- 10. Audit Logs (Read-Only) ---
@router.get("/audit-logs")
def list_admin_audit_logs(
    role: Optional[str] = Query(default=None),
    entity_type: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    q = db.query(AuditLog)
    if role and role != "all":
        q = q.filter(AuditLog.role == role)
    if entity_type and entity_type != "all":
        q = q.filter(AuditLog.entity_type == entity_type)
    logs = q.order_by(AuditLog.created_at.desc()).limit(100).all()

    summary = AuditSummaryAgent().run({"logs": [{"action": l.action} for l in logs[:20]]})
    return {
        "summary": summary["summary"],
        "logs": [
            {
                "id": l.id,
                "user_name": l.user.full_name if l.user else "System",
                "role": l.role,
                "action": l.action,
                "entity_type": l.entity_type,
                "entity_id": l.entity_id,
                "previous_value": _sanitize_text(l.previous_value_json),
                "new_value": _sanitize_text(l.new_value_json),
                "created_at": l.created_at.isoformat(),
            }
            for l in logs
        ],
    }


@router.get("/audit-logs/export")
def export_admin_audit_logs(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(200).all()
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["id", "user", "role", "action", "entity_type", "entity_id", "timestamp"])
    for l in logs:
        writer.writerow([l.id, l.user.full_name if l.user else "System", l.role, l.action, l.entity_type, l.entity_id, l.created_at.isoformat()])
    return Response(
        content=out.getvalue().encode("utf-8"),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="NEXORA_Audit_Logs.csv"'},
    )


# --- 11. Administrative Reports ---
@router.post("/reports/generate")
def generate_admin_report(
    payload: AdminReportRequest,
    current_user: User = Depends(require_role(["admin"])),
    db: Session = Depends(get_db),
):
    headers: List[str] = []
    rows: List[List[str]] = []
    summary: List[str] = []

    if payload.report_type == "User Activity Report":
        users = db.query(User).all()
        headers = ["Name", "Email", "Role", "Status"]
        rows = [[u.full_name, u.email, u.role, u.status] for u in users]
        summary = [f"Total provisioned users: {len(users)}", f"Active users: {sum(1 for u in users if u.status == 'Active')}"]
    elif payload.report_type == "Agent Health Report":
        logs = db.query(AgentLog).all()
        headers = ["Agent", "Status", "Latency (ms)", "Timestamp"]
        rows = [[l.agent_name, l.status, str(l.latency_ms or 42), l.created_at.strftime("%Y-%m-%d %H:%M")] for l in logs[:25]]
        summary = [f"Total agent invocations: {len(logs)}", f"Failed runs: {sum(1 for l in logs if l.status == 'failed')}"]
    elif payload.report_type == "Import Summary Report":
        imps = db.query(DataImportJob).all()
        headers = ["Type", "File", "Status", "Success/Total"]
        rows = [[i.import_type, i.file_name, i.status, f"{i.successful_rows}/{i.total_rows}"] for i in imps]
        summary = [f"Total CSV import jobs: {len(imps)}"]
    else:
        headers = ["Entity", "Count"]
        rows = [
            ["Users", str(db.query(User).count())],
            ["Institutions", str(db.query(Institution).count())],
            ["Courses", str(db.query(Course).count())],
            ["Certifications", str(db.query(Certification).count())],
            ["Jobs", str(db.query(Job).count())],
        ]
        summary = ["Platform catalog and institutional summary."]

    rep = AdminReport(
        report_type=payload.report_type,
        title=payload.report_type,
        generated_by=current_user.id,
        payload_json=json.dumps({"headers": headers, "rows": rows, "summary": summary}),
    )
    db.add(rep)
    db.flush()
    _audit(db, current_user, "Generated Admin Report", "admin_report", rep.id)
    db.commit()
    return {"id": rep.id, "title": rep.title, "headers": headers, "rows": rows, "summary": summary}


@router.get("/reports")
def list_admin_reports(current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    return [
        {"id": r.id, "report_type": r.report_type, "title": r.title, "created_at": r.created_at.isoformat()}
        for r in db.query(AdminReport).order_by(AdminReport.created_at.desc()).all()
    ]


@router.get("/reports/{report_id}/download")
def download_admin_report(report_id: int, current_user: User = Depends(require_role(["admin"])), db: Session = Depends(get_db)):
    r = db.query(AdminReport).filter(AdminReport.id == report_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Report not found")
    data = json.loads(r.payload_json or "{}")
    pdf_bytes = generate_faculty_report_pdf(
        title=r.title,
        report_type=r.report_type,
        faculty_name=current_user.full_name,
        department="NEXORA Platform Administration",
        academic_year="2026-2027",
        generated_at=r.created_at.strftime("%Y-%m-%d %H:%M UTC"),
        summary_points=data.get("summary", []),
        headers=data.get("headers", []),
        rows=data.get("rows", []),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="NEXORA_Admin_Report_{r.id}.pdf"'},
    )
