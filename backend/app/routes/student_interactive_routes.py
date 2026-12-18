import hashlib
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.agents.base import AIQuotaExceededError, BaseAgent
from app.agents.doubt_solver_agent import DoubtSolverAgent
from app.agents.dynamic_exam_agent import DynamicExamAgent
from app.agents.flashcard_agent import FlashcardAgent
from app.agents.resource_curator_agent import ResourceCuratorAgent, check_url_verified
from app.auth.security import require_role
from app.database import get_db
from app.models.faculty_models import StudentInterestLog, SyllabusDocument
from app.models.learning_models import (
    AiCourseLesson,
    AiCourseModule,
    DoubtFaqCache,
    ExamBlueprint,
    ExamQuestionBank,
    LearningPathMilestone,
    LearningResource,
    StudentCourseLessonProgress,
    StudentDoubtMessage,
    StudentDoubtThread,
    StudentFlashcardProgress,
    StudentLearningPath,
    StudentResourceInteraction,
    UnitFlashcardDeck,
)
from app.models.models import Course, ExamAttempt, MockExam, Question, StudentProfile, User
from app.services.course_builder_service import (
    build_ai_course,
    ensure_lesson_generated,
    serialize_ai_course,
    serialize_ai_lesson,
)
from app.services.rag_service import search_knowledge_chunks

router = APIRouter(prefix="/api/student", tags=["Student Interactive"])


def _get_student_profile(user: User, db: Session) -> StudentProfile:
    sp = db.query(StudentProfile).filter(StudentProfile.user_id == user.id).first()
    if not sp:
        sp = StudentProfile(
            user_id=user.id,
            college=user.institution or "",
            branch=user.department or "Computer Science",
            department_id=user.department_id,
        )
        db.add(sp)
        db.commit()
        db.refresh(sp)
    return sp


def serialize_learning_path(lp: StudentLearningPath) -> Dict[str, Any]:
    try:
        prefs = json.loads(lp.preferences_json or "{}")
    except Exception:
        prefs = {}
    try:
        ahead = json.loads(lp.ahead_of_syllabus_topics_json or "[]")
    except Exception:
        ahead = []
    try:
        tips = json.loads(lp.study_schedule_tips_json or "[]")
    except Exception:
        tips = []

    milestones_out = []
    for m in lp.milestones:
        milestones_out.append(
            {
                "id": m.id,
                "phase_number": m.phase_number,
                "week_range": m.week_range,
                "title": m.title,
                "syllabus_bridge": m.syllabus_bridge,
                "industry_gap_filled": m.industry_gap_filled,
                "topics": json.loads(m.topics_json or "[]"),
                "recommended_courses": json.loads(m.recommended_courses_json or "[]"),
                "recommended_certifications": json.loads(m.recommended_certs_json or "[]"),
                "external_resources": json.loads(m.external_resources_json or "[]"),
                "mini_project": m.mini_project,
                "practice_exam_topic": m.practice_exam_topic,
                "is_completed": m.is_completed,
                "quiz_passed": m.quiz_passed,
                "quiz_score": m.quiz_score,
                "completed_at": m.completed_at.isoformat() if m.completed_at else None,
            }
        )

    completed_cnt = sum(1 for m in lp.milestones if m.is_completed)
    total_cnt = max(len(lp.milestones), 1)
    return {
        "id": lp.id,
        "path_title": lp.path_title,
        "summary": lp.summary,
        "syllabus_gap_analysis": lp.syllabus_gap_analysis,
        "ahead_of_syllabus_topics": ahead,
        "milestones": milestones_out,
        "study_schedule_tips": tips,
        "career_readiness_outcome": lp.career_readiness_outcome,
        "student_year": lp.student_year,
        "student_semester": lp.student_semester,
        "interested_domain": lp.interested_domain,
        "weekly_hours": lp.weekly_hours,
        "preferences": prefs,
        "completion_pct": round((completed_cnt / total_cnt) * 100),
        "created_at": lp.created_at.isoformat(),
    }


# --- 1. AI Quota Status ---
@router.get("/ai-quota")
def get_student_ai_quota(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    return BaseAgent.get_quota_summary(db, current_user.id)


# --- 2. Curated & Student-Customizable Learning Resources ---
class ResourceCreateRequest(BaseModel):
    title: str
    url: str
    resource_type: str = "Documentation"
    learning_style: str = "Hands-on"
    domain: str = "Artificial Intelligence"
    skill_tag: str = ""
    level: str = "Beginner"
    description: str = ""
    share_with_peers: bool = False


class ResourceInteractRequest(BaseModel):
    is_bookmarked: Optional[bool] = None
    is_helpful: Optional[bool] = None
    is_completed: Optional[bool] = None
    personal_note: Optional[str] = None


class SwapResourceRequest(BaseModel):
    current_resource_title: str = ""
    student_wish: str = ""
    learning_style: str = "Hands-on"
    cost_preference: str = "free"


class ApplyResourceRequest(BaseModel):
    replace_url: Optional[str] = None
    title: str
    resource_type: str = "Documentation"
    learning_style: str = "Hands-on"
    url: str
    why_useful: str = ""
    is_verified: bool = True


@router.get("/resources")
def list_learning_resources(
    domain: Optional[str] = Query(default=None),
    resource_type: Optional[str] = Query(default=None),
    learning_style: Optional[str] = Query(default=None),
    scope: Optional[str] = Query(default=None),  # all, curated, faculty, mine, shared
    q: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    query = db.query(LearningResource).filter(
        LearningResource.status == "Active",
        or_(
            LearningResource.source_scope != "student_personal",
            LearningResource.owner_user_id == current_user.id,
        ),
    )
    if sp.department_id:
        query = query.filter(
            (LearningResource.department_id == sp.department_id) | (LearningResource.department_id.is_(None))
        )
    if domain and domain != "all":
        query = query.filter(LearningResource.domain == domain)
    if resource_type and resource_type != "all":
        query = query.filter(LearningResource.resource_type == resource_type)
    if learning_style and learning_style != "all":
        query = query.filter(LearningResource.learning_style == learning_style)
    if scope == "mine":
        query = query.filter(LearningResource.owner_user_id == current_user.id)
    elif scope and scope != "all":
        query = query.filter(LearningResource.source_scope == scope)

    rows = query.order_by(LearningResource.upvotes.desc(), LearningResource.created_at.desc()).all()
    if q and q.strip():
        kw = q.strip().lower()
        rows = [
            r
            for r in rows
            if kw in f"{r.title} {r.skill_tag} {r.description} {r.domain}".lower()
        ]

    interactions = {
        it.resource_id: it
        for it in db.query(StudentResourceInteraction).filter(StudentResourceInteraction.student_id == sp.id).all()
    }
    return [
        {
            "id": r.id,
            "title": r.title,
            "resource_type": r.resource_type,
            "learning_style": r.learning_style,
            "domain": r.domain,
            "skill_tag": r.skill_tag,
            "level": r.level,
            "url": r.url,
            "description": r.description,
            "is_verified": r.is_verified,
            "source_scope": r.source_scope,
            "unit_title": r.unit_title,
            "upvotes": r.upvotes,
            "is_owner": r.owner_user_id == current_user.id,
            "is_bookmarked": interactions[r.id].is_bookmarked if r.id in interactions else False,
            "is_helpful": interactions[r.id].is_helpful if r.id in interactions else False,
            "is_completed": interactions[r.id].is_completed if r.id in interactions else False,
            "personal_note": interactions[r.id].personal_note if r.id in interactions else "",
        }
        for r in rows
    ]


@router.post("/resources")
def create_student_resource(
    payload: ResourceCreateRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    url = payload.url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        raise HTTPException(status_code=400, detail="Please enter a valid http/https URL.")
    verified = check_url_verified(url)
    r = LearningResource(
        title=payload.title.strip(),
        url=url,
        resource_type=payload.resource_type,
        learning_style=payload.learning_style,
        domain=payload.domain,
        skill_tag=payload.skill_tag.strip(),
        level=payload.level,
        description=payload.description.strip(),
        is_verified=verified,
        source_scope="student_shared" if payload.share_with_peers else "student_personal",
        owner_user_id=current_user.id,
        department_id=sp.department_id if payload.share_with_peers else None,
    )
    db.add(r)
    db.flush()
    db.add(StudentResourceInteraction(student_id=sp.id, resource_id=r.id, is_bookmarked=True))
    db.commit()
    return {"id": r.id, "is_verified": verified, "source_scope": r.source_scope}


@router.post("/resources/{resource_id}/interact")
def interact_with_resource(
    resource_id: int,
    payload: ResourceInteractRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    res = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Learning resource not found.")
    inter = (
        db.query(StudentResourceInteraction)
        .filter(
            StudentResourceInteraction.student_id == sp.id,
            StudentResourceInteraction.resource_id == res.id,
        )
        .first()
    )
    if not inter:
        inter = StudentResourceInteraction(student_id=sp.id, resource_id=res.id)
        db.add(inter)

    if payload.is_bookmarked is not None:
        inter.is_bookmarked = payload.is_bookmarked
    if payload.is_completed is not None:
        inter.is_completed = payload.is_completed
    if payload.personal_note is not None:
        inter.personal_note = payload.personal_note
    if payload.is_helpful is not None and payload.is_helpful != inter.is_helpful:
        inter.is_helpful = payload.is_helpful
        res.upvotes = max(0, res.upvotes + (1 if payload.is_helpful else -1))

    db.commit()
    return {"status": "updated", "upvotes": res.upvotes}


# --- 3. Persistent Learning Paths, Milestone Swap & DB Mastery ---
@router.get("/learning-paths")
def list_student_learning_paths(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    paths = (
        db.query(StudentLearningPath)
        .filter(StudentLearningPath.student_id == sp.id)
        .order_by(StudentLearningPath.updated_at.desc())
        .all()
    )
    return [serialize_learning_path(p) for p in paths]


@router.get("/learning-paths/{path_id}")
def get_student_learning_path_detail(
    path_id: int,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    lp = (
        db.query(StudentLearningPath)
        .filter(StudentLearningPath.id == path_id, StudentLearningPath.student_id == sp.id)
        .first()
    )
    if not lp:
        raise HTTPException(status_code=404, detail="Learning path not found.")
    return serialize_learning_path(lp)


@router.delete("/learning-paths/{path_id}")
def delete_student_learning_path(
    path_id: int,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    lp = (
        db.query(StudentLearningPath)
        .filter(StudentLearningPath.id == path_id, StudentLearningPath.student_id == sp.id)
        .first()
    )
    if not lp:
        raise HTTPException(status_code=404, detail="Learning path not found.")
    db.delete(lp)
    db.commit()
    return {"status": "deleted"}


class MilestoneToggleRequest(BaseModel):
    is_completed: bool


@router.patch("/learning-paths/{path_id}/milestones/{milestone_id}")
def toggle_learning_path_milestone(
    path_id: int,
    milestone_id: int,
    payload: MilestoneToggleRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    lp = (
        db.query(StudentLearningPath)
        .filter(StudentLearningPath.id == path_id, StudentLearningPath.student_id == sp.id)
        .first()
    )
    if not lp:
        raise HTTPException(status_code=404, detail="Learning path not found.")
    ms = (
        db.query(LearningPathMilestone)
        .filter(LearningPathMilestone.id == milestone_id, LearningPathMilestone.path_id == lp.id)
        .first()
    )
    if not ms:
        raise HTTPException(status_code=404, detail="Milestone not found.")
    ms.is_completed = payload.is_completed
    ms.completed_at = datetime.now(timezone.utc) if payload.is_completed else None
    db.commit()
    return {"id": ms.id, "is_completed": ms.is_completed}


@router.post("/learning-paths/{path_id}/milestones/{milestone_id}/swap-resource")
def swap_milestone_resource(
    path_id: int,
    milestone_id: int,
    payload: SwapResourceRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    lp = (
        db.query(StudentLearningPath)
        .filter(StudentLearningPath.id == path_id, StudentLearningPath.student_id == sp.id)
        .first()
    )
    if not lp:
        raise HTTPException(status_code=404, detail="Learning path not found.")
    ms = (
        db.query(LearningPathMilestone)
        .filter(LearningPathMilestone.id == milestone_id, LearningPathMilestone.path_id == lp.id)
        .first()
    )
    if not ms:
        raise HTTPException(status_code=404, detail="Milestone not found.")

    pool = [
        {
            "id": r.id,
            "title": r.title,
            "resource_type": r.resource_type,
            "learning_style": r.learning_style,
            "skill_tag": r.skill_tag,
            "url": r.url,
        }
        for r in db.query(LearningResource).filter(LearningResource.status == "Active").limit(30).all()
    ]
    topics = json.loads(ms.topics_json or "[]")
    try:
        return ResourceCuratorAgent().run(
            {
                "domain": lp.interested_domain,
                "topic_context": f"{ms.title} ({', '.join(topics[:6])})",
                "current_resource_title": payload.current_resource_title,
                "student_wish": payload.student_wish,
                "learning_style": payload.learning_style,
                "cost_preference": payload.cost_preference,
                "curated_pool": pool,
            },
            db=db,
            student_id=sp.id,
            user_id=current_user.id,
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))


@router.post("/learning-paths/{path_id}/milestones/{milestone_id}/apply-resource")
def apply_milestone_resource(
    path_id: int,
    milestone_id: int,
    payload: ApplyResourceRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    lp = (
        db.query(StudentLearningPath)
        .filter(StudentLearningPath.id == path_id, StudentLearningPath.student_id == sp.id)
        .first()
    )
    if not lp:
        raise HTTPException(status_code=404, detail="Learning path not found.")
    ms = (
        db.query(LearningPathMilestone)
        .filter(LearningPathMilestone.id == milestone_id, LearningPathMilestone.path_id == lp.id)
        .first()
    )
    if not ms:
        raise HTTPException(status_code=404, detail="Milestone not found.")

    ext = json.loads(ms.external_resources_json or "[]")
    new_entry = {
        "title": payload.title.strip(),
        "resource_type": payload.resource_type,
        "learning_style": payload.learning_style,
        "url": payload.url.strip(),
        "why_useful": payload.why_useful.strip() or "Customized by student preference",
        "is_verified": payload.is_verified,
        "source_scope": "student_customized",
    }
    if payload.replace_url:
        replaced = False
        updated_list = []
        for item in ext:
            if not replaced and item.get("url") == payload.replace_url:
                updated_list.append(new_entry)
                replaced = True
            else:
                updated_list.append(item)
        if not replaced:
            updated_list.append(new_entry)
        ext = updated_list
    else:
        ext.append(new_entry)

    ms.external_resources_json = json.dumps(ext)
    db.commit()
    return {"external_resources": ext}


# --- 4. Contextual AI Doubt Solver (With FAQ Cache + Sliding History) ---
class DoubtAskRequest(BaseModel):
    thread_id: Optional[int] = None
    question: str
    domain: str = "Computer Science"
    lesson_title: str = ""
    course_id: Optional[int] = None
    milestone_id: Optional[int] = None
    exam_question_id: Optional[int] = None
    exam_context: str = ""
    explanation_style: str = "Simple Intuition"


@router.get("/doubts")
def list_doubt_threads(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    threads = (
        db.query(StudentDoubtThread)
        .filter(StudentDoubtThread.student_id == sp.id)
        .order_by(StudentDoubtThread.updated_at.desc())
        .limit(25)
        .all()
    )
    return [
        {
            "id": t.id,
            "title": t.title,
            "domain": t.domain,
            "lesson_title": t.lesson_title,
            "explanation_style": t.explanation_style,
            "is_resolved": t.is_resolved,
            "message_count": len(t.messages),
            "updated_at": t.updated_at.isoformat(),
        }
        for t in threads
    ]


@router.get("/doubts/{thread_id}")
def get_doubt_thread_detail(
    thread_id: int,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    t = (
        db.query(StudentDoubtThread)
        .filter(StudentDoubtThread.id == thread_id, StudentDoubtThread.student_id == sp.id)
        .first()
    )
    if not t:
        raise HTTPException(status_code=404, detail="Doubt thread not found.")
    return {
        "id": t.id,
        "title": t.title,
        "domain": t.domain,
        "lesson_title": t.lesson_title,
        "explanation_style": t.explanation_style,
        "is_resolved": t.is_resolved,
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "explanation_style": m.explanation_style,
                "quick_check": json.loads(m.quick_check_json or "{}"),
                "cache_hit": m.cache_hit,
                "created_at": m.created_at.isoformat(),
            }
            for m in t.messages
        ],
    }


@router.post("/doubts/ask")
def ask_student_doubt(
    payload: DoubtAskRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    question_clean = payload.question.strip()
    if len(question_clean) < 3:
        raise HTTPException(status_code=400, detail="Please type a clear doubt question.")

    thread = None
    history: List[Dict[str, str]] = []
    if payload.thread_id:
        thread = (
            db.query(StudentDoubtThread)
            .filter(StudentDoubtThread.id == payload.thread_id, StudentDoubtThread.student_id == sp.id)
            .first()
        )
        if thread:
            history = [{"role": m.role, "content": m.content[:400]} for m in thread.messages[-4:]]

    if not thread:
        thread = StudentDoubtThread(
            student_id=sp.id,
            department_id=sp.department_id,
            course_id=payload.course_id,
            lesson_title=payload.lesson_title,
            milestone_id=payload.milestone_id,
            exam_question_id=payload.exam_question_id,
            title=question_clean[:120],
            domain=payload.domain,
            explanation_style=payload.explanation_style,
        )
        db.add(thread)
        db.flush()

    db.add(StudentDoubtMessage(thread_id=thread.id, role="student", content=question_clean, explanation_style=payload.explanation_style))

    # Build concise grounded syllabus snippet
    syllabus_parts: List[str] = []
    docs = (
        db.query(SyllabusDocument)
        .filter(
            SyllabusDocument.is_active.is_(True),
            (SyllabusDocument.department_id == sp.department_id) | (SyllabusDocument.department_id.is_(None)),
        )
        .limit(6)
        .all()
    )
    for d in docs:
        if d.parsed_syllabus and (
            payload.course_id == d.course_id
            or payload.domain.lower() in (d.course.domain if d.course else "").lower()
        ):
            syllabus_parts.append(f"{d.parsed_syllabus.course_title}: {d.parsed_syllabus.units_json[:600]}")

    # Check shared FAQ cache ONLY for initial standalone concept doubts (saves tokens across cohorts)
    normalized_q = " ".join(question_clean.lower().split())
    cache_key = hashlib.sha256(
        f"{payload.course_id or 0}|{payload.lesson_title.lower()}|{payload.explanation_style.lower()}|{normalized_q}".encode()
    ).hexdigest()[:40]

    cached = None
    if not history and not payload.exam_context:
        cached = db.query(DoubtFaqCache).filter(DoubtFaqCache.cache_key == cache_key).first()

    if cached:
        cached.hit_count += 1
        answer_md = cached.answer_markdown
        qc = json.loads(cached.quick_check_json or "{}")
        citations = qc.pop("citations", []) if isinstance(qc, dict) else []
        topic_tag = payload.lesson_title or payload.domain
        follow_ups = ["Give me another example", "Show exam-style key points"]
        cache_hit = True
        # Record cache-hit telemetry without consuming quota
        DoubtSolverAgent()._record_usage(db, current_user.id, latency_ms=5, cache_hit=True, status="success")
    else:
        rag_chunks = search_knowledge_chunks(
            db,
            query_text=f"{question_clean} {payload.lesson_title} {payload.domain}",
            department_id=sp.department_id,
            domain=payload.domain,
            course_id=payload.course_id,
            limit=3,
        )
        try:
            agent_out = DoubtSolverAgent().run(
                {
                    "question": question_clean,
                    "explanation_style": payload.explanation_style,
                    "domain": payload.domain,
                    "lesson_title": payload.lesson_title,
                    "syllabus_snippet": "\n".join(syllabus_parts),
                    "rag_chunks": rag_chunks,
                    "exam_context": payload.exam_context,
                    "history": history,
                },
                db=db,
                student_id=sp.id,
                user_id=current_user.id,
            )
        except AIQuotaExceededError as exc:
            db.rollback()
            raise HTTPException(status_code=429, detail=str(exc))

        answer_md = f"{agent_out['answer_markdown']}\n\n**Key Takeaway:** {agent_out['key_takeaway']}"
        qc = agent_out["quick_check"]
        citations = agent_out.get("citations") or []
        topic_tag = agent_out["topic_tag"]
        follow_ups = agent_out["follow_up_prompts"]
        cache_hit = False

        if not history and not payload.exam_context:
            db.add(
                DoubtFaqCache(
                    cache_key=cache_key,
                    course_id=payload.course_id,
                    lesson_title=payload.lesson_title,
                    explanation_style=payload.explanation_style,
                    question_text=question_clean,
                    answer_markdown=answer_md,
                    quick_check_json=json.dumps({**qc, "citations": citations}),
                )
            )

    assistant_msg = StudentDoubtMessage(
        thread_id=thread.id,
        role="assistant",
        content=answer_md,
        explanation_style=payload.explanation_style,
        quick_check_json=json.dumps({**qc, "follow_ups": follow_ups, "citations": citations}),
        cache_hit=cache_hit,
    )
    db.add(assistant_msg)

    # Signal Faculty / Mentor Doubt Heatmap
    db.add(
        StudentInterestLog(
            student_id=sp.id,
            source_type="doubt",
            domain=payload.domain,
            topic_wish=topic_tag[:200] or question_clean[:200],
            target_role=sp.target_role or "",
            semester=sp.semester,
        )
    )
    db.commit()

    return {
        "thread_id": thread.id,
        "topic_tag": topic_tag,
        "cache_hit": cache_hit,
        "message": {
            "id": assistant_msg.id,
            "role": "assistant",
            "content": answer_md,
            "explanation_style": payload.explanation_style,
            "quick_check": {**qc, "follow_ups": follow_ups, "citations": citations},
            "cache_hit": cache_hit,
            "created_at": assistant_msg.created_at.isoformat(),
        },
    }


@router.patch("/doubts/{thread_id}/resolve")
def toggle_doubt_resolved(
    thread_id: int,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    t = (
        db.query(StudentDoubtThread)
        .filter(StudentDoubtThread.id == thread_id, StudentDoubtThread.student_id == sp.id)
        .first()
    )
    if not t:
        raise HTTPException(status_code=404, detail="Doubt thread not found.")
    t.is_resolved = not t.is_resolved
    db.commit()
    return {"id": t.id, "is_resolved": t.is_resolved}


# --- 5. Fixed-Pattern Varying Blueprint Exams & Interactive Practice Check ---
class BlueprintStartRequest(BaseModel):
    mode: str = "exam"  # exam | practice
    focus_weak_skills: bool = False
    custom_focus: str = ""
    milestone_id: Optional[int] = None


class PracticeCheckRequest(BaseModel):
    attempt_id: int
    question_id: int
    selected_option: str


@router.get("/exam-blueprints")
def list_exam_blueprints(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    blueprints = (
        db.query(ExamBlueprint)
        .filter(
            ExamBlueprint.is_active.is_(True),
            or_(ExamBlueprint.department_id == sp.department_id, ExamBlueprint.department_id.is_(None)),
        )
        .order_by(ExamBlueprint.id.asc())
        .all()
    )
    attempts = (
        db.query(ExamAttempt)
        .filter(
            ExamAttempt.student_id == sp.id,
            ExamAttempt.blueprint_id.isnot(None),
            ExamAttempt.completed_at.isnot(None),
        )
        .order_by(ExamAttempt.completed_at.asc())
        .all()
    )
    att_by_bp: Dict[int, List[Dict[str, Any]]] = {}
    for a in attempts:
        att_by_bp.setdefault(int(a.blueprint_id), []).append(
            {"attempt_id": a.id, "score": float(a.score or 0), "mode": a.mode}
        )

    out = []
    for bp in blueprints:
        try:
            sections = json.loads(bp.pattern_spec_json or "[]")
        except Exception:
            sections = []
        hist = att_by_bp.get(bp.id, [])
        out.append(
            {
                "id": bp.id,
                "title": bp.title,
                "domain": bp.domain,
                "duration_minutes": bp.duration_minutes,
                "description": bp.description,
                "sections": sections,
                "total_questions": sum(int(s.get("question_count") or 1) for s in sections),
                "total_marks": sum(int(s.get("question_count") or 1) * int(s.get("marks_per_question") or 1) for s in sections),
                "attempts_count": len(hist),
                "latest_score": hist[-1]["score"] if hist else None,
                "latest_attempt_id": hist[-1]["attempt_id"] if hist else None,
                "score_trend": [h["score"] for h in hist[-6:]],
            }
        )
    return out


@router.post("/exam-blueprints/{blueprint_id}/start")
def start_blueprint_varying_exam(
    blueprint_id: int,
    payload: BlueprintStartRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    """Serve the exact same pattern blueprint with fresh, non-repeating questions (banked first, then LLM)."""
    sp = _get_student_profile(current_user, db)
    bp = db.query(ExamBlueprint).filter(ExamBlueprint.id == blueprint_id, ExamBlueprint.is_active.is_(True)).first()
    if not bp:
        raise HTTPException(status_code=404, detail="Exam pattern blueprint not found.")

    try:
        sections = json.loads(bp.pattern_spec_json or "[]")
    except Exception:
        sections = []

    # Gather question texts already seen by this student for anti-repeat
    prior_attempts = (
        db.query(ExamAttempt)
        .filter(ExamAttempt.student_id == sp.id, ExamAttempt.blueprint_id == bp.id)
        .order_by(ExamAttempt.started_at.desc())
        .limit(8)
        .all()
    )
    seen_texts = set()
    weak_skills: List[str] = []
    for pa in prior_attempts:
        try:
            snap = json.loads(pa.paper_snapshot_json or "{}")
            for qmeta in snap.values():
                if qmeta.get("question_text"):
                    seen_texts.add(qmeta["question_text"].strip().lower())
        except Exception:
            pass
        if not weak_skills and pa.report_json:
            try:
                weak_skills = json.loads(pa.report_json).get("weak_areas", [])
            except Exception:
                pass

    # Step 1: Try assembling paper from unseen ExamQuestionBank entries matching blueprint sections (0 LLM calls!)
    selected_bank_items: List[ExamQuestionBank] = []
    if not payload.custom_focus.strip() and not (payload.focus_weak_skills and weak_skills):
        candidate_bank = (
            db.query(ExamQuestionBank)
            .filter(ExamQuestionBank.blueprint_id == bp.id)
            .all()
        )
        unseen_pool = [b for b in candidate_bank if b.question_text.strip().lower() not in seen_texts]
        for sec in sections:
            needed = int(sec.get("question_count") or 1)
            fmt = (sec.get("question_format") or "mcq").lower()
            matching = [
                b for b in unseen_pool
                if (b.question_format or "mcq").lower() == fmt and b not in selected_bank_items
            ]
            if len(matching) < needed:
                selected_bank_items = []
                break
            selected_bank_items.extend(matching[:needed])

    questions_payload: List[Dict[str, Any]] = []
    if selected_bank_items:
        for b in selected_bank_items:
            p = json.loads(b.payload_json or "{}")
            questions_payload.append(
                {
                    "section_name": b.section_name,
                    "question_format": b.question_format,
                    "marks": b.marks,
                    "question_text": b.question_text,
                    "option_a": p.get("option_a", ""),
                    "option_b": p.get("option_b", ""),
                    "option_c": p.get("option_c", ""),
                    "option_d": p.get("option_d", ""),
                    "correct_option": b.correct_answer if b.question_format in {"mcq", "code_trace"} else "A",
                    "correct_answer": b.correct_answer,
                    "skill_tag": b.skill_tag,
                    "difficulty": b.difficulty,
                    "hints": json.loads(b.hints_json or "[]"),
                    "explanation": b.explanation,
                    "payload": p,
                }
            )
    else:
        # Generate fresh non-repeating paper via DynamicExamAgent adhering to exact Blueprint pattern
        try:
            gen = DynamicExamAgent().run(
                {
                    "domain": bp.domain,
                    "topic_wish": payload.custom_focus or bp.description,
                    "semester": sp.semester,
                    "target_role": sp.target_role,
                    "pattern_spec": sections,
                    "seen_question_stems": list(seen_texts)[:20],
                    "weak_skills": weak_skills if payload.focus_weak_skills else [],
                },
                db=db,
                student_id=sp.id,
                user_id=current_user.id,
            )
        except AIQuotaExceededError as exc:
            raise HTTPException(status_code=429, detail=str(exc))

        questions_payload = gen["questions"]
        for qp in questions_payload:
            db.add(
                ExamQuestionBank(
                    blueprint_id=bp.id,
                    domain=bp.domain,
                    course_id=bp.course_id,
                    section_name=qp.get("section_name") or "Core Section",
                    skill_tag=qp.get("skill_tag") or bp.domain,
                    difficulty=qp.get("difficulty") or "Intermediate",
                    question_format=qp.get("question_format") or "mcq",
                    marks=int(qp.get("marks") or 1),
                    question_text=qp["question_text"],
                    payload_json=json.dumps(qp.get("payload") or {}),
                    correct_answer=qp.get("correct_answer") or qp.get("correct_option") or "A",
                    hints_json=json.dumps(qp.get("hints") or []),
                    explanation=qp.get("explanation") or "",
                )
            )

    # Create attempt-scoped MockExam + Questions + ExamAttempt with interactive snapshot
    exam = MockExam(
        title=f"{bp.title} — Paper #{len(prior_attempts) + 1}",
        domain=bp.domain,
        duration_minutes=bp.duration_minutes,
        total_questions=len(questions_payload),
        difficulty="Pattern-Based",
        status="Active",
    )
    db.add(exam)
    db.flush()

    q_rows: List[Question] = []
    snapshot: Dict[str, Any] = {}
    for qp in questions_payload:
        q_row = Question(
            exam_id=exam.id,
            question_text=qp["question_text"],
            option_a=(qp.get("option_a") or "A")[:300],
            option_b=(qp.get("option_b") or "B")[:300],
            option_c=(qp.get("option_c") or "C")[:300],
            option_d=(qp.get("option_d") or "D")[:300],
            correct_option=(qp.get("correct_option") or "A")[:1],
            skill_tag=(qp.get("skill_tag") or bp.domain)[:80],
            difficulty=(qp.get("difficulty") or "Intermediate")[:30],
            status="Active",
            explanation=qp.get("explanation") or "",
        )
        db.add(q_row)
        db.flush()
        q_rows.append(q_row)
        p_meta = dict(qp.get("payload") or {})
        snapshot[str(q_row.id)] = {
            "question_text": q_row.question_text,
            "question_format": qp.get("question_format") or "mcq",
            "section_name": qp.get("section_name") or "Core Assessment",
            "marks": int(qp.get("marks") or 1),
            "code_snippet": p_meta.get("code_snippet", ""),
            "scrambled_steps": p_meta.get("scrambled_steps", []),
            "correct_steps": p_meta.get("correct_steps", []),
            "left_items": p_meta.get("left_items", []),
            "right_options": p_meta.get("right_options", []),
            "correct_pairs": p_meta.get("correct_pairs", {}),
            "hints": qp.get("hints") or [],
            "correct_answer": qp.get("correct_answer") or q_row.correct_option,
        }

    attempt = ExamAttempt(
        student_id=sp.id,
        exam_id=exam.id,
        blueprint_id=bp.id,
        mode=payload.mode if payload.mode in {"exam", "practice"} else "exam",
        milestone_id=payload.milestone_id,
        paper_snapshot_json=json.dumps(snapshot),
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    return {
        "id": exam.id,
        "attempt_id": attempt.id,
        "blueprint_id": bp.id,
        "mode": attempt.mode,
        "title": exam.title,
        "domain": exam.domain,
        "duration_minutes": exam.duration_minutes,
        "total_questions": len(q_rows),
        "difficulty": exam.difficulty,
        "used_bank": bool(selected_bank_items),
        "questions": [
            {
                "id": q.id,
                "question_text": q.question_text,
                "option_a": q.option_a,
                "option_b": q.option_b,
                "option_c": q.option_c,
                "option_d": q.option_d,
                "skill_tag": q.skill_tag,
                "question_format": snapshot[str(q.id)]["question_format"],
                "section_name": snapshot[str(q.id)]["section_name"],
                "marks": snapshot[str(q.id)]["marks"],
                "code_snippet": snapshot[str(q.id)]["code_snippet"],
                "scrambled_steps": snapshot[str(q.id)]["scrambled_steps"],
                "left_items": snapshot[str(q.id)]["left_items"],
                "right_options": snapshot[str(q.id)]["right_options"],
                "hints": snapshot[str(q.id)]["hints"],
            }
            for q in q_rows
        ],
    }


@router.post("/exams/{exam_id}/practice-check")
def practice_check_single_question(
    exam_id: int,
    payload: PracticeCheckRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    """Instant deterministic answer check in Interactive Practice Mode (0 LLM tokens)."""
    sp = _get_student_profile(current_user, db)
    attempt = (
        db.query(ExamAttempt)
        .filter(
            ExamAttempt.id == payload.attempt_id,
            ExamAttempt.student_id == sp.id,
            ExamAttempt.exam_id == exam_id,
        )
        .first()
    )
    if not attempt:
        raise HTTPException(status_code=404, detail="Attempt not found.")
    q = db.query(Question).filter(Question.id == payload.question_id, Question.exam_id == exam_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Question not found.")

    snap = {}
    try:
        snap = json.loads(attempt.paper_snapshot_json or "{}").get(str(q.id), {})
    except Exception:
        snap = {}

    fmt = (snap.get("question_format") or "mcq").lower()
    raw_sel = (payload.selected_option or "").strip()
    is_correct = False
    correct_display = q.correct_option

    if fmt == "ordering":
        expected = snap.get("correct_steps") or []
        try:
            user_steps = json.loads(raw_sel) if raw_sel else []
        except Exception:
            user_steps = []
        is_correct = bool(expected) and [s.strip() for s in user_steps] == [s.strip() for s in expected]
        correct_display = " -> ".join(expected)
    elif fmt == "matching":
        expected_map = snap.get("correct_pairs") or {}
        try:
            user_map = json.loads(raw_sel) if raw_sel else {}
        except Exception:
            user_map = {}
        is_correct = bool(expected_map) and all(
            (user_map.get(k) or "").strip() == str(v).strip() for k, v in expected_map.items()
        )
        correct_display = ", ".join(f"{k} -> {v}" for k, v in expected_map.items())
    else:
        is_correct = raw_sel.upper() == q.correct_option.upper()
        correct_display = q.correct_option

    return {
        "question_id": q.id,
        "is_correct": is_correct,
        "correct_answer": correct_display,
        "explanation": q.explanation,
    }


# --- 6. Cached Active-Recall Unit Flashcards ---
class FlashcardDeckRequest(BaseModel):
    unit_title: str
    domain: str = "Artificial Intelligence"
    course_id: Optional[int] = None
    topics: List[str] = Field(default_factory=list)


class FlashcardRateRequest(BaseModel):
    card_index: int
    confidence: str = "medium"  # easy, medium, hard


@router.post("/flashcards/deck")
def get_or_generate_flashcard_deck(
    payload: FlashcardDeckRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    unit_clean = payload.unit_title.strip()
    deck = (
        db.query(UnitFlashcardDeck)
        .filter(
            UnitFlashcardDeck.unit_title.ilike(unit_clean),
            (UnitFlashcardDeck.course_id == payload.course_id) if payload.course_id else (UnitFlashcardDeck.domain == payload.domain),
        )
        .first()
    )
    cards: List[Dict[str, Any]] = []
    if deck:
        try:
            parsed_cards = json.loads(deck.cards_json or "[]")
            if isinstance(parsed_cards, list) and len(parsed_cards) > 0:
                cards = parsed_cards
        except Exception:
            cards = []

    cache_hit = False
    if deck and cards:
        cache_hit = True
        FlashcardAgent()._record_usage(db, current_user.id, latency_ms=4, cache_hit=True, status="success")
        db.commit()
    else:
        try:
            out = FlashcardAgent().run(
                {
                    "unit_title": unit_clean,
                    "domain": payload.domain,
                    "topics": payload.topics,
                    "count": 6,
                },
                db=db,
                student_id=sp.id,
                user_id=current_user.id,
            )
        except AIQuotaExceededError as exc:
            raise HTTPException(status_code=429, detail=str(exc))

        cards = out.get("cards") or []
        if deck:
            deck.cards_json = json.dumps(cards)
        else:
            deck = UnitFlashcardDeck(
                course_id=payload.course_id,
                domain=payload.domain,
                unit_title=unit_clean[:220],
                cards_json=json.dumps(cards),
            )
            db.add(deck)
        db.commit()
        db.refresh(deck)

    prog_map = {
        p.card_index: p.confidence
        for p in db.query(StudentFlashcardProgress)
        .filter(StudentFlashcardProgress.student_id == sp.id, StudentFlashcardProgress.deck_id == deck.id)
        .all()
    }
    return {
        "deck_id": deck.id,
        "unit_title": deck.unit_title,
        "domain": deck.domain,
        "cache_hit": cache_hit,
        "cards": [{**c, "index": idx, "confidence": prog_map.get(idx, "unrated")} for idx, c in enumerate(cards)],
    }


@router.post("/flashcards/{deck_id}/rate")
def rate_flashcard(
    deck_id: int,
    payload: FlashcardRateRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    deck = db.query(UnitFlashcardDeck).filter(UnitFlashcardDeck.id == deck_id).first()
    if not deck:
        raise HTTPException(status_code=404, detail="Flashcard deck not found.")
    prog = (
        db.query(StudentFlashcardProgress)
        .filter(
            StudentFlashcardProgress.student_id == sp.id,
            StudentFlashcardProgress.deck_id == deck_id,
            StudentFlashcardProgress.card_index == payload.card_index,
        )
        .first()
    )
    conf = payload.confidence if payload.confidence in {"easy", "medium", "hard"} else "medium"
    if not prog:
        prog = StudentFlashcardProgress(
            student_id=sp.id,
            deck_id=deck_id,
            card_index=payload.card_index,
            confidence=conf,
        )
        db.add(prog)
    else:
        prog.confidence = conf
        prog.review_count += 1
    db.commit()
    return {"deck_id": deck_id, "card_index": payload.card_index, "confidence": conf}


# --- 7. AI Course Builder, Interactive Player & RAG Search ---
class AiCourseBuildRequest(BaseModel):
    topic_wish: str = Field(..., min_length=3, max_length=250)
    domain: str = "Artificial Intelligence"
    level: str = "Intermediate"
    learning_style: str = "Hands-on"
    num_modules: int = Field(default=4, ge=3, le=5)


class LessonCompleteRequest(BaseModel):
    is_completed: Optional[bool] = None
    check_passed: Optional[bool] = None
    preferred_view: Optional[str] = None


def _visible_ai_courses_filter(current_user: User, sp: StudentProfile):
    if sp.department_id:
        return (
            (Course.is_published.is_(True) & ((Course.department_id.is_(None)) | (Course.department_id == sp.department_id)))
            | (Course.created_by_user_id == current_user.id)
        )
    return (Course.is_published.is_(True)) | (Course.created_by_user_id == current_user.id)


def _assert_student_ai_course_access(db: Session, course_id: int, current_user: User, sp: StudentProfile) -> Course:
    course = (
        db.query(Course)
        .filter(
            Course.id == course_id,
            Course.source_type == "ai_built",
            _visible_ai_courses_filter(current_user, sp),
        )
        .first()
    )
    if not course:
        raise HTTPException(status_code=404, detail="AI Built Course not found or not accessible.")
    return course


@router.get("/ai-courses")
def list_student_ai_courses(
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    rows = (
        db.query(Course)
        .filter(Course.source_type == "ai_built", _visible_ai_courses_filter(current_user, sp))
        .order_by(Course.id.desc())
        .all()
    )
    return [serialize_ai_course(db, c, student_id=sp.id) for c in rows]


@router.post("/ai-courses/build")
def build_student_ai_course(
    payload: AiCourseBuildRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    try:
        course_dto = build_ai_course(
            db,
            creator=current_user,
            topic_wish=payload.topic_wish.strip(),
            domain=payload.domain.strip(),
            level=payload.level.strip(),
            learning_style=payload.learning_style.strip(),
            num_modules=payload.num_modules,
            dept_id=sp.department_id,
            department_name=sp.branch or current_user.department or "Engineering",
            semester=sp.semester,
            is_published=False,
            syllabus_gaps="",
            student_id=sp.id,
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))

    db.add(
        StudentInterestLog(
            student_id=sp.id,
            source_type="custom_goal",
            domain=payload.domain.strip(),
            topic_wish=payload.topic_wish.strip()[:200],
            target_role=sp.target_role or "",
            semester=sp.semester,
        )
    )
    db.commit()
    return course_dto


@router.get("/ai-courses/{course_id}")
def get_student_ai_course_detail(
    course_id: int,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    course = _assert_student_ai_course_access(db, course_id, current_user, sp)
    return serialize_ai_course(db, course, student_id=sp.id)


@router.get("/ai-courses/{course_id}/lessons/{lesson_id}")
def get_student_ai_lesson(
    course_id: int,
    lesson_id: int,
    learning_style: str = Query(default="Hands-on"),
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    course = _assert_student_ai_course_access(db, course_id, current_user, sp)
    lesson = (
        db.query(AiCourseLesson)
        .join(AiCourseModule, AiCourseLesson.module_id == AiCourseModule.id)
        .filter(AiCourseLesson.id == lesson_id, AiCourseModule.course_id == course.id)
        .first()
    )
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found in this AI course.")

    try:
        lesson, cache_hit = ensure_lesson_generated(
            db,
            lesson=lesson,
            module=lesson.module,
            course=course,
            user_id=current_user.id,
            student_id=sp.id,
            learning_style=learning_style,
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))

    prog = (
        db.query(StudentCourseLessonProgress)
        .filter(
            StudentCourseLessonProgress.student_id == sp.id,
            StudentCourseLessonProgress.lesson_id == lesson.id,
        )
        .first()
    )
    return serialize_ai_lesson(lesson, lesson.module, course, progress=prog, cache_hit=cache_hit)


@router.post("/ai-courses/{course_id}/lessons/{lesson_id}/complete")
def update_student_ai_lesson_progress(
    course_id: int,
    lesson_id: int,
    payload: LessonCompleteRequest,
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    course = _assert_student_ai_course_access(db, course_id, current_user, sp)
    lesson = (
        db.query(AiCourseLesson)
        .join(AiCourseModule, AiCourseLesson.module_id == AiCourseModule.id)
        .filter(AiCourseLesson.id == lesson_id, AiCourseModule.course_id == course.id)
        .first()
    )
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found in this AI course.")

    prog = (
        db.query(StudentCourseLessonProgress)
        .filter(
            StudentCourseLessonProgress.student_id == sp.id,
            StudentCourseLessonProgress.lesson_id == lesson.id,
        )
        .first()
    )
    if not prog:
        prog = StudentCourseLessonProgress(student_id=sp.id, lesson_id=lesson.id)
        db.add(prog)

    if payload.is_completed is not None:
        prog.is_completed = bool(payload.is_completed)
        prog.completed_at = datetime.now(timezone.utc) if prog.is_completed else None
    if payload.check_passed is not None:
        prog.check_passed = bool(payload.check_passed)
    if payload.preferred_view in {"study", "exam"}:
        prog.preferred_view = payload.preferred_view

    db.commit()
    db.refresh(prog)
    course_summary = serialize_ai_course(db, course, student_id=sp.id)
    return {
        "lesson_id": lesson.id,
        "is_completed": prog.is_completed,
        "check_passed": prog.check_passed,
        "preferred_view": prog.preferred_view,
        "progress_pct": course_summary["progress_pct"],
        "completed_lessons": course_summary["completed_lessons"],
        "total_lessons": course_summary["total_lessons"],
    }


@router.get("/rag/search")
def search_student_rag(
    q: str = Query(..., min_length=2),
    domain: Optional[str] = Query(default=None),
    course_id: Optional[int] = Query(default=None),
    limit: int = Query(default=6, ge=1, le=10),
    current_user: User = Depends(require_role(["student"])),
    db: Session = Depends(get_db),
):
    sp = _get_student_profile(current_user, db)
    return {
        "query": q,
        "results": search_knowledge_chunks(
            db,
            query_text=q,
            department_id=sp.department_id,
            domain=domain,
            course_id=course_id,
            limit=limit,
        ),
    }
