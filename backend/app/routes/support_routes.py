from __future__ import annotations

import os
import re
import threading
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.security import get_current_user, require_role
from app.database import get_db
from app.models.admin_models import Institution, SupportFeedbackTicket
from app.models.faculty_models import AuditLog, FacultyProfile
from app.models.models import StudentProfile, User
from app.models.university_models import Department

router = APIRouter(prefix="/api/support", tags=["Support & Feedback"])

_CONTACT_LOCK = threading.Lock()
_CONTACT_RATE_BUCKETS: Dict[str, List[float]] = {}
_CONTACT_WINDOW_SECONDS = 900  # 15 minutes
_CONTACT_MAX_PER_WINDOW = 5

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

PUBLIC_CATEGORIES = (
    "Institutional Onboarding",
    "Login / Account Access",
    "Bug Report",
    "General Inquiry",
)

# Role-scoped categories and deterministic default routing targets.
# NOTE: HODs never route tickets back to their own department inbox.
ROLE_FEEDBACK_CONFIG: Dict[str, Dict[str, Any]] = {
    "student": {
        "title": "Student Feedback & Support",
        "categories": [
            {
                "label": "Syllabus / Academic Query",
                "target": "department",
                "description": "Missing units, subject syllabus discrepancies, or mentor queries (routed to your Department HOD).",
            },
            {
                "label": "Course & Learning Path Feedback",
                "target": "department",
                "description": "Feedback on course recommendations, semester bridges, or departmental labs (routed to your Department HOD).",
            },
            {
                "label": "Mock Exam & Flashcard Quality",
                "target": "admin",
                "description": "Report exam question quality, difficulty balance, or flashcard deck suggestions.",
            },
            {
                "label": "AI Doubt & Resume Copilot Feedback",
                "target": "admin",
                "description": "Feedback on AI study mentor answers, ATS scoring, or resume tailoring.",
            },
            {
                "label": "Career & Job Recommendations",
                "target": "admin",
                "description": "Suggestions on internship/job matching accuracy or missing target roles.",
            },
            {
                "label": "Bug Report",
                "target": "admin",
                "description": "Report page crashes, broken downloads, or UI issues to Platform Engineering.",
            },
            {
                "label": "Login / Account Access",
                "target": "admin",
                "description": "Password reset, college ID login, or session access help.",
            },
        ],
    },
    "faculty": {
        "title": "Faculty Feedback & Curriculum Desk",
        "categories": [
            {
                "label": "Syllabus Upload & Topic Query",
                "target": "department",
                "description": "Department syllabus versioning, shared subject packs, or lesson mapping queries (routed to your HOD).",
            },
            {
                "label": "Section Roster / Mentor Assignment",
                "target": "department",
                "description": "Request student batch corrections, section moves, or mentor assignment updates from your HOD.",
            },
            {
                "label": "Training Session & Approval Query",
                "target": "department",
                "description": "Follow up on workshop proposals, FDP requests, or lab scheduling with your HOD.",
            },
            {
                "label": "AI Syllabus Parser & Gap Analysis",
                "target": "admin",
                "description": "Feedback on OCR/PDF extraction quality, topic parsing, or gap scoring accuracy.",
            },
            {
                "label": "Feature Suggestion",
                "target": "admin",
                "description": "Propose improvements to curriculum mapping, reports, or faculty analytics.",
            },
            {
                "label": "Bug Report",
                "target": "admin",
                "description": "Report upload failures, export errors, or UI bugs to Platform Support.",
            },
        ],
    },
    "hod": {
        "title": "HOD Escalation & Platform Feedback",
        "categories": [
            {
                "label": "Institution / Training Escalation",
                "target": "university",
                "description": "Escalate faculty upskilling workshops, lab budgets, or approval delays to University Leadership.",
            },
            {
                "label": "Cross-Department Curriculum Policy",
                "target": "university",
                "description": "Align multidisciplinary electives or institutional syllabus standards with University Leadership.",
            },
            {
                "label": "Department CSV Sync / Onboarding Issue",
                "target": "admin",
                "description": "Report bulk student/faculty CSV import errors or credential sync issues to Platform Admin.",
            },
            {
                "label": "AI Advisory & Parser Quality",
                "target": "admin",
                "description": "Feedback on multi-semester syllabus extraction, RAG indexing, or demand reports.",
            },
            {
                "label": "Feature Suggestion",
                "target": "admin",
                "description": "Request new department governance or export capabilities.",
            },
            {
                "label": "Bug Report",
                "target": "admin",
                "description": "Report technical issues or system errors to Platform Engineering.",
            },
        ],
    },
    "university": {
        "title": "Institutional Feedback & Admin Support",
        "categories": [
            {
                "label": "HOD / Department Provisioning Issue",
                "target": "admin",
                "description": "Assistance with branch setup, HOD onboarding, or institutional account mapping.",
            },
            {
                "label": "Accreditation & Audit Report Request",
                "target": "admin",
                "description": "Request NAAC/NBA metrics, custom compliance columns, or audit export enhancements.",
            },
            {
                "label": "AI Readiness & Analytics Quality",
                "target": "admin",
                "description": "Feedback on department readiness benchmarks and cross-branch skill gap analytics.",
            },
            {
                "label": "Institution Access & Governance",
                "target": "admin",
                "description": "Manage leadership access permissions, SSO/credential policy, or institution settings.",
            },
            {
                "label": "Feature Suggestion",
                "target": "admin",
                "description": "Propose executive dashboard widgets, workflows, or institutional oversight features.",
            },
            {
                "label": "Bug Report",
                "target": "admin",
                "description": "Report chart, export, or portal bugs directly to NEXORA Platform Support.",
            },
        ],
    },
}

DEFAULT_FEEDBACK_ROLE = "student"


class PublicContactRequest(BaseModel):
    sender_name: str = Field(..., min_length=2, max_length=120)
    sender_email: str = Field(..., min_length=5, max_length=160)
    institution: str = Field(default="", max_length=180)
    category: str = Field(default="Institutional Onboarding", max_length=80)
    subject: str = Field(..., min_length=3, max_length=200)
    message: str = Field(..., min_length=10, max_length=3000)
    website: str = ""  # honeypot field; must stay blank


class AuthenticatedFeedbackRequest(BaseModel):
    category: str = Field(default="Feature Suggestion", max_length=80)
    subject: str = Field(..., min_length=3, max_length=200)
    message: str = Field(..., min_length=5, max_length=3000)
    rating: Optional[int] = Field(default=None, ge=1, le=5)
    page_url: str = Field(default="", max_length=240)


class TicketTriageUpdate(BaseModel):
    status: Literal["Open", "In Review", "Resolved", "Closed"]
    resolution_note: str = Field(default="", max_length=2000)


def _check_public_rate_limit(client_ip: str) -> None:
    if os.getenv("DISABLE_CONTACT_RATE_LIMIT", "").lower() == "true":
        return
    now = time.time()
    cutoff = now - _CONTACT_WINDOW_SECONDS
    with _CONTACT_LOCK:
        hits = [ts for ts in _CONTACT_RATE_BUCKETS.get(client_ip, []) if ts > cutoff]
        if len(hits) >= _CONTACT_MAX_PER_WINDOW:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many contact requests from this address. Please wait a few minutes and try again.",
            )
        hits.append(now)
        _CONTACT_RATE_BUCKETS[client_ip] = hits


def _resolve_user_department_id(user: User, db: Session) -> Optional[int]:
    if user.department_id:
        return user.department_id
    sp = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    if sp and sp.department_id:
        return sp.department_id
    fp = db.query(FacultyProfile).filter(FacultyProfile.user_id == user.id).first()
    if fp and fp.department_id:
        return fp.department_id
    dept = db.query(Department).filter(Department.hod_user_id == user.id).first()
    if dept:
        return dept.id
    if user.department:
        by_name = db.query(Department).filter(Department.name == user.department).first()
        if by_name:
            return by_name.id
    return None


def _resolve_user_institution_id(user: User, db: Session, dept_id: Optional[int] = None) -> Optional[int]:
    if user.institution_id:
        return user.institution_id
    if dept_id:
        dept = db.query(Department).filter(Department.id == dept_id).first()
        if dept and dept.institution_id:
            return dept.institution_id
    if user.institution:
        inst = db.query(Institution).filter(Institution.name == user.institution).first()
        if inst:
            return inst.id
    return None


def _get_role_feedback_spec(role: str) -> Dict[str, Any]:
    return ROLE_FEEDBACK_CONFIG.get((role or "").lower(), ROLE_FEEDBACK_CONFIG[DEFAULT_FEEDBACK_ROLE])


def _resolve_feedback_category_and_target(
    role: str,
    raw_category: str,
    dept_id: Optional[int],
    inst_id: Optional[int],
) -> tuple[str, str]:
    spec = _get_role_feedback_spec(role)
    categories = spec["categories"]
    matched = next((c for c in categories if c["label"].lower() == (raw_category or "").strip().lower()), None)
    if not matched:
        matched = categories[0]
    desired_target = matched["target"]
    if desired_target == "department":
        target = "department" if (role != "hod" and dept_id is not None) else "admin"
    elif desired_target == "university":
        target = "university" if inst_id is not None else "admin"
    else:
        target = "admin"
    return matched["label"], target


def _serialize_ticket(t: SupportFeedbackTicket, dept_map: Optional[Dict[int, str]] = None) -> Dict[str, Any]:
    dept_name = (dept_map or {}).get(t.department_id) if t.department_id else None
    return {
        "id": t.id,
        "ticket_code": t.ticket_code,
        "kind": t.kind,
        "category": t.category,
        "routing_target": t.routing_target,
        "user_id": t.user_id,
        "sender_name": t.sender_name,
        "sender_email": t.sender_email,
        "sender_role": t.sender_role,
        "institution_id": t.institution_id,
        "department_id": t.department_id,
        "department_name": dept_name,
        "page_url": t.page_url or "",
        "rating": t.rating,
        "subject": t.subject,
        "message": t.message,
        "status": t.status,
        "resolution_note": t.resolution_note or "",
        "resolved_at": t.resolved_at.isoformat() if t.resolved_at else None,
        "created_at": t.created_at.isoformat(),
    }


def _assign_ticket_code_and_commit(db: Session, ticket: SupportFeedbackTicket) -> SupportFeedbackTicket:
    year = datetime.now(timezone.utc).year
    db.add(ticket)
    db.flush()
    ticket.ticket_code = f"NX-{year}-{ticket.id:04d}"
    db.commit()
    db.refresh(ticket)
    return ticket


@router.post("/contact")
def submit_public_contact(
    payload: PublicContactRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Public Contact Us submission endpoint with IP rate-limiting & honeypot guard (0 LLM tokens)."""
    if payload.website.strip():
        raise HTTPException(status_code=400, detail="Invalid submission.")

    client_ip = request.client.host if request.client else "unknown"
    _check_public_rate_limit(client_ip)

    email = payload.sender_email.strip()
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    category = payload.category.strip()
    if category not in PUBLIC_CATEGORIES:
        category = "General Inquiry"

    inst_note = f"[Institution: {payload.institution.strip()}]\n" if payload.institution.strip() else ""
    ticket = SupportFeedbackTicket(
        ticket_code="PENDING",
        kind="contact",
        category=category,
        routing_target="admin",
        user_id=None,
        sender_name=payload.sender_name.strip(),
        sender_email=email,
        sender_role="guest",
        subject=payload.subject.strip(),
        message=f"{inst_note}{payload.message.strip()}",
        status="Open",
    )
    _assign_ticket_code_and_commit(db, ticket)
    return {
        "ticket_code": ticket.ticket_code,
        "status": ticket.status,
        "message": f"Thank you! Your inquiry ({ticket.ticket_code}) has been logged for our institutional support team.",
    }


@router.get("/config")
def get_role_feedback_config(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return role-tailored feedback categories and resolved escalation destinations."""
    dept_id = _resolve_user_department_id(current_user, db)
    inst_id = _resolve_user_institution_id(current_user, db, dept_id)
    dept_name = None
    if dept_id:
        dept = db.query(Department).filter(Department.id == dept_id).first()
        dept_name = dept.name if dept else current_user.department
    inst_name = current_user.institution or None
    if inst_id and not inst_name:
        inst = db.query(Institution).filter(Institution.id == inst_id).first()
        inst_name = inst.name if inst else None

    spec = _get_role_feedback_spec(current_user.role)
    categories = []
    for item in spec["categories"]:
        _, resolved_target = _resolve_feedback_category_and_target(
            current_user.role, item["label"], dept_id, inst_id
        )
        categories.append({**item, "resolved_target": resolved_target})

    return {
        "role": current_user.role,
        "title": spec["title"],
        "department_id": dept_id,
        "department_name": dept_name,
        "institution_id": inst_id,
        "institution_name": inst_name,
        "categories": categories,
    }


@router.post("/feedback")
def submit_authenticated_feedback(
    payload: AuthenticatedFeedbackRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Authenticated portal feedback & support ticket with role-based category validation & routing."""
    dept_id = _resolve_user_department_id(current_user, db)
    inst_id = _resolve_user_institution_id(current_user, db, dept_id)
    category, routing_target = _resolve_feedback_category_and_target(
        current_user.role, payload.category, dept_id, inst_id
    )

    ticket = SupportFeedbackTicket(
        ticket_code="PENDING",
        kind="feedback",
        category=category,
        routing_target=routing_target,
        user_id=current_user.id,
        sender_name=current_user.full_name,
        sender_email=current_user.email,
        sender_role=current_user.role,
        institution_id=inst_id,
        department_id=dept_id,
        page_url=payload.page_url.strip()[:240],
        rating=payload.rating,
        subject=payload.subject.strip(),
        message=payload.message.strip(),
        status="Open",
    )
    _assign_ticket_code_and_commit(db, ticket)
    dept_map = {d.id: d.name for d in db.query(Department).all()}
    return _serialize_ticket(ticket, dept_map)


@router.get("/my")
def list_my_support_tickets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return all feedback and support tickets submitted by the currently signed-in user."""
    rows = (
        db.query(SupportFeedbackTicket)
        .filter(SupportFeedbackTicket.user_id == current_user.id)
        .order_by(SupportFeedbackTicket.created_at.desc(), SupportFeedbackTicket.id.desc())
        .limit(50)
        .all()
    )
    dept_map = {d.id: d.name for d in db.query(Department).all()}
    return [_serialize_ticket(t, dept_map) for t in rows]


def _empty_inbox_response() -> Dict[str, Any]:
    return {
        "summary": {
            "total": 0,
            "open_count": 0,
            "in_review_count": 0,
            "resolved_count": 0,
            "avg_rating": None,
            "by_category": {},
            "by_role": {},
        },
        "items": [],
    }


@router.get("/inbox")
def get_support_triage_inbox(
    kind: Optional[str] = Query(default=None),
    ticket_status: Optional[str] = Query(default=None, alias="status"),
    category: Optional[str] = Query(default=None),
    sender_role: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["admin", "hod", "university"])),
    db: Session = Depends(get_db),
):
    """Role-scoped triage inbox: Admin sees all; HOD sees department tickets; University sees HOD escalations."""
    q = db.query(SupportFeedbackTicket)
    if current_user.role == "hod":
        dept_id = _resolve_user_department_id(current_user, db)
        if not dept_id:
            return _empty_inbox_response()
        q = q.filter(
            SupportFeedbackTicket.routing_target == "department",
            SupportFeedbackTicket.department_id == dept_id,
        )
    elif current_user.role == "university":
        inst_id = _resolve_user_institution_id(current_user, db)
        if not inst_id:
            return _empty_inbox_response()
        q = q.filter(
            SupportFeedbackTicket.routing_target == "university",
            SupportFeedbackTicket.institution_id == inst_id,
        )

    all_scoped = q.order_by(SupportFeedbackTicket.created_at.desc(), SupportFeedbackTicket.id.desc()).all()

    ratings = [t.rating for t in all_scoped if t.rating is not None]
    avg_rating = round(sum(ratings) / len(ratings), 2) if ratings else None
    by_category: Dict[str, int] = {}
    by_role: Dict[str, int] = {}
    for t in all_scoped:
        by_category[t.category] = by_category.get(t.category, 0) + 1
        r_key = (t.sender_role or "guest").lower()
        by_role[r_key] = by_role.get(r_key, 0) + 1

    filtered = all_scoped
    if kind and kind != "all":
        filtered = [t for t in filtered if t.kind == kind]
    if ticket_status and ticket_status != "all":
        filtered = [t for t in filtered if t.status == ticket_status]
    if category and category != "all":
        filtered = [t for t in filtered if t.category == category]
    if sender_role and sender_role != "all":
        filtered = [t for t in filtered if (t.sender_role or "").lower() == sender_role.lower()]

    dept_map = {d.id: d.name for d in db.query(Department).all()}
    return {
        "summary": {
            "total": len(all_scoped),
            "open_count": sum(1 for t in all_scoped if t.status == "Open"),
            "in_review_count": sum(1 for t in all_scoped if t.status == "In Review"),
            "resolved_count": sum(1 for t in all_scoped if t.status in {"Resolved", "Closed"}),
            "avg_rating": avg_rating,
            "by_category": by_category,
            "by_role": by_role,
        },
        "items": [_serialize_ticket(t, dept_map) for t in filtered],
    }


@router.patch("/inbox/{ticket_id}")
def update_support_ticket_triage(
    ticket_id: int,
    payload: TicketTriageUpdate,
    current_user: User = Depends(require_role(["admin", "hod", "university"])),
    db: Session = Depends(get_db),
):
    """Reply to and update status on a feedback or contact ticket with strict role boundary enforcement."""
    ticket = db.query(SupportFeedbackTicket).filter(SupportFeedbackTicket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found.")

    if current_user.role == "hod":
        dept_id = _resolve_user_department_id(current_user, db)
        if ticket.routing_target != "department" or not dept_id or ticket.department_id != dept_id:
            raise HTTPException(status_code=403, detail="Access denied: ticket belongs to another scope or department.")
    elif current_user.role == "university":
        inst_id = _resolve_user_institution_id(current_user, db)
        if ticket.routing_target != "university" or not inst_id or ticket.institution_id != inst_id:
            raise HTTPException(status_code=403, detail="Access denied: ticket belongs to another scope or institution.")

    ticket.status = payload.status
    if payload.resolution_note.strip():
        ticket.resolution_note = payload.resolution_note.strip()
    if payload.status in {"Resolved", "Closed"}:
        ticket.resolved_by_user_id = current_user.id
        ticket.resolved_at = datetime.now(timezone.utc)

    db.add(
        AuditLog(
            user_id=current_user.id,
            role=current_user.role,
            action=f"Updated Ticket {ticket.ticket_code} -> {ticket.status}",
            entity_type="support_feedback_ticket",
            entity_id=ticket.id,
        )
    )
    db.commit()
    db.refresh(ticket)
    dept_map = {d.id: d.name for d in db.query(Department).all()}
    return _serialize_ticket(ticket, dept_map)
