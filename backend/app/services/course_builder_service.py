from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.agents.base import AIQuotaExceededError, BaseAgent
from app.agents.course_builder_agent import CourseOutlineAgent, LessonContentAgent
from app.agents.dynamic_exam_agent import DynamicExamAgent
from app.agents.flashcard_agent import FlashcardAgent
from app.models.admin_models import AiUsageLedger
from app.models.faculty_models import SyllabusDocument
from app.models.learning_models import (
    AiCourseLesson,
    AiCourseModule,
    ExamBlueprint,
    ExamQuestionBank,
    StudentCourseLessonProgress,
    UnitFlashcardDeck,
)
from app.models.models import Course, User
from app.services.rag_service import (
    index_syllabus_document,
    search_knowledge_chunks,
    sync_rag_corpus_baseline,
)


def _safe_json_loads(raw: Optional[str], default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def _split_skills_csv(skills_csv: Optional[str]) -> List[str]:
    return [s.strip() for s in (skills_csv or "").split(",") if s.strip()]


def _gather_course_rag_chunks(
    db: Session,
    query_text: str,
    department_id: Optional[int],
    domain: str,
    course_id: Optional[int] = None,
    limit: int = 4,
) -> List[Dict[str, Any]]:
    chunks: List[Dict[str, Any]] = []
    seen_ids = set()
    if course_id:
        for ch in search_knowledge_chunks(
            db,
            query_text=query_text,
            department_id=department_id,
            domain=domain,
            course_id=course_id,
            limit=limit,
        ):
            if ch["chunk_id"] not in seen_ids:
                seen_ids.add(ch["chunk_id"])
                chunks.append(ch)
    if len(chunks) < limit:
        for ch in search_knowledge_chunks(
            db,
            query_text=query_text,
            department_id=department_id,
            domain=domain,
            course_id=None,
            limit=limit,
        ):
            if ch["chunk_id"] not in seen_ids:
                seen_ids.add(ch["chunk_id"])
                chunks.append(ch)
            if len(chunks) >= limit:
                break
    return chunks


def serialize_ai_course(
    db: Session,
    course: Course,
    student_id: Optional[int] = None,
) -> Dict[str, Any]:
    modules = (
        db.query(AiCourseModule)
        .filter(AiCourseModule.course_id == course.id)
        .order_by(AiCourseModule.module_order.asc(), AiCourseModule.id.asc())
        .all()
    )
    lesson_ids: List[int] = []
    for mod in modules:
        for les in mod.lessons:
            lesson_ids.append(les.id)

    prog_map: Dict[int, StudentCourseLessonProgress] = {}
    if student_id and lesson_ids:
        rows = (
            db.query(StudentCourseLessonProgress)
            .filter(
                StudentCourseLessonProgress.student_id == student_id,
                StudentCourseLessonProgress.lesson_id.in_(lesson_ids),
            )
            .all()
        )
        prog_map = {r.lesson_id: r for r in rows}

    completed_lessons = 0
    total_lessons = 0
    serialized_modules: List[Dict[str, Any]] = []
    for mod in modules:
        lessons_out: List[Dict[str, Any]] = []
        for les in sorted(mod.lessons, key=lambda x: (x.lesson_order, x.id)):
            total_lessons += 1
            prog = prog_map.get(les.id)
            is_completed = bool(prog.is_completed) if prog else False
            if is_completed:
                completed_lessons += 1
            lessons_out.append(
                {
                    "id": les.id,
                    "lesson_order": les.lesson_order,
                    "title": les.title,
                    "is_generated": bool(les.is_generated),
                    "is_completed": is_completed,
                    "check_passed": bool(prog.check_passed) if prog else False,
                    "preferred_view": prog.preferred_view if prog else "study",
                }
            )
        serialized_modules.append(
            {
                "id": mod.id,
                "module_order": mod.module_order,
                "title": mod.title,
                "syllabus_gap_addressed": mod.syllabus_gap_addressed or "",
                "learning_objectives": _safe_json_loads(mod.learning_objectives_json, []),
                "estimated_minutes": mod.estimated_minutes,
                "lessons": lessons_out,
            }
        )

    progress_pct = round((completed_lessons / total_lessons) * 100.0, 1) if total_lessons > 0 else 0.0
    return {
        "id": course.id,
        "title": course.title,
        "provider": course.provider,
        "description": course.description,
        "domain": course.domain,
        "level": course.level,
        "duration": course.duration,
        "url": course.url,
        "skills": _split_skills_csv(course.skills_csv),
        "source_type": course.source_type,
        "department_id": course.department_id,
        "semester": course.semester,
        "created_by_user_id": course.created_by_user_id,
        "is_published": bool(course.is_published),
        "total_lessons": total_lessons,
        "completed_lessons": completed_lessons,
        "progress_pct": progress_pct,
        "modules": serialized_modules,
    }


def serialize_ai_lesson(
    lesson: AiCourseLesson,
    module: AiCourseModule,
    course: Course,
    progress: Optional[StudentCourseLessonProgress] = None,
    cache_hit: bool = True,
) -> Dict[str, Any]:
    return {
        "course_id": course.id,
        "course_title": course.title,
        "domain": course.domain,
        "module_id": module.id,
        "module_title": module.title,
        "syllabus_gap_addressed": module.syllabus_gap_addressed or "",
        "lesson_id": lesson.id,
        "lesson_order": lesson.lesson_order,
        "title": lesson.title,
        "is_generated": bool(lesson.is_generated),
        "cache_hit": cache_hit,
        "study_markdown": lesson.study_markdown or "",
        "code_example": lesson.code_example or "",
        "exam_sheet_markdown": lesson.exam_sheet_markdown or "",
        "key_takeaways": _safe_json_loads(lesson.key_takeaways_json, []),
        "mini_exercise": lesson.mini_exercise or "",
        "practice_check": _safe_json_loads(lesson.practice_check_json, {}),
        "citations": _safe_json_loads(lesson.citations_json, []),
        "is_completed": bool(progress.is_completed) if progress else False,
        "check_passed": bool(progress.check_passed) if progress else False,
        "preferred_view": progress.preferred_view if progress else "study",
    }


def build_ai_course(
    db: Session,
    creator: User,
    topic_wish: str,
    domain: str,
    level: str = "Intermediate",
    learning_style: str = "Hands-on",
    num_modules: int = 4,
    dept_id: Optional[int] = None,
    department_name: str = "Engineering Department",
    semester: Optional[int] = None,
    is_published: bool = False,
    syllabus_gaps: str = "",
    student_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Build an Outline-first AI Course grounded in internal/curated FTS5 RAG chunks."""
    num_modules = max(3, min(int(num_modules or 4), 5))
    rag_chunks = _gather_course_rag_chunks(
        db,
        query_text=f"{topic_wish} {domain} {syllabus_gaps}",
        department_id=dept_id,
        domain=domain,
        course_id=None,
        limit=5,
    )

    outline = CourseOutlineAgent().run(
        {
            "topic_wish": topic_wish,
            "domain": domain,
            "level": level,
            "learning_style": learning_style,
            "num_modules": num_modules,
            "department_name": department_name,
            "rag_chunks": rag_chunks,
            "syllabus_gaps": syllabus_gaps,
        },
        db=db,
        student_id=student_id,
        user_id=creator.id,
    )

    modules_spec = outline.get("modules") or []
    total_minutes = sum(int(m.get("estimated_minutes") or 45) for m in modules_spec)
    skills = [str(s).strip() for s in (outline.get("skills") or [domain]) if str(s).strip()]

    course = Course(
        title=(outline.get("course_title") or f"{topic_wish} ({domain})")[:200],
        provider="NEXORA AI Course Studio",
        description=outline.get("course_description") or f"AI-built bridge course for {topic_wish}",
        domain=domain[:80],
        level=(outline.get("level") or level)[:40],
        duration=f"{total_minutes} mins ({len(modules_spec)} modules)",
        price_type="free",
        price=0.0,
        url="/student/courses",
        thumbnail_url="",
        skills_csv=", ".join(skills) if skills else domain,
        source_type="ai_built",
        department_id=dept_id,
        semester=semester,
        created_by_user_id=creator.id,
        is_published=is_published,
        rating=4.8,
        status="Active",
    )
    db.add(course)
    db.flush()
    course.url = f"/student/courses/built/{course.id}"

    for m_idx, mod_data in enumerate(modules_spec, start=1):
        mod_row = AiCourseModule(
            course_id=course.id,
            module_order=m_idx,
            title=str(mod_data.get("title") or f"Module {m_idx}")[:220],
            syllabus_gap_addressed=str(mod_data.get("syllabus_gap_addressed") or ""),
            learning_objectives_json=json.dumps(mod_data.get("learning_objectives") or []),
            estimated_minutes=max(15, int(mod_data.get("estimated_minutes") or 45)),
        )
        db.add(mod_row)
        db.flush()

        lesson_titles = mod_data.get("lesson_titles") or [f"{mod_row.title} Foundations", f"{mod_row.title} Applied Lab"]
        for l_idx, l_title in enumerate(lesson_titles, start=1):
            db.add(
                AiCourseLesson(
                    module_id=mod_row.id,
                    lesson_order=l_idx,
                    title=str(l_title)[:220],
                    is_generated=False,
                )
            )

    db.commit()
    db.refresh(course)
    return serialize_ai_course(db, course, student_id=student_id)


def ensure_lesson_generated(
    db: Session,
    lesson: AiCourseLesson,
    module: AiCourseModule,
    course: Course,
    user_id: Optional[int],
    student_id: Optional[int] = None,
    learning_style: str = "Hands-on",
) -> Tuple[AiCourseLesson, bool]:
    """Return DB-cached lesson if present; otherwise generate once via LessonContentAgent with RAG."""
    if lesson.is_generated and (lesson.study_markdown or lesson.exam_sheet_markdown):
        if user_id is not None:
            LessonContentAgent()._record_usage(db, user_id, latency_ms=3, cache_hit=True, status="success")
            db.commit()
        return lesson, True

    rag_chunks = _gather_course_rag_chunks(
        db,
        query_text=f"{course.domain} {module.title} {lesson.title}",
        department_id=course.department_id,
        domain=course.domain,
        course_id=course.id,
        limit=4,
    )

    out = LessonContentAgent().run(
        {
            "course_title": course.title,
            "module_title": module.title,
            "lesson_title": lesson.title,
            "domain": course.domain,
            "learning_style": learning_style,
            "rag_chunks": rag_chunks,
        },
        db=db,
        student_id=student_id,
        user_id=user_id,
    )

    lesson.study_markdown = out.get("study_markdown") or ""
    lesson.code_example = out.get("code_example") or ""
    lesson.exam_sheet_markdown = out.get("exam_sheet_markdown") or ""
    lesson.key_takeaways_json = json.dumps(out.get("key_takeaways") or [])
    lesson.mini_exercise = out.get("mini_exercise") or ""
    lesson.practice_check_json = json.dumps(out.get("practice_check") or {})
    lesson.citations_json = json.dumps(out.get("citations") or [])
    lesson.is_generated = True
    db.commit()
    db.refresh(lesson)
    return lesson, False


def _prewarm_budget_ok(db: Session, user_id: int) -> Tuple[bool, str]:
    """Enforce token safety floor: reserve >= 35% of daily capacity for live student requests."""
    pool = BaseAgent.get_key_pool_status()
    pool_size = int(pool.get("groq_pool_size") or 0)
    cooling = int(pool.get("cooling_keys_count") or 0)
    if cooling > 1 or (pool_size > 0 and cooling >= pool_size):
        return False, "safety_floor_keys_cooling"

    day_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    system_calls_today = (
        db.query(AiUsageLedger)
        .filter(
            AiUsageLedger.cache_hit.is_(False),
            AiUsageLedger.status == "success",
            AiUsageLedger.created_at >= day_start,
        )
        .count()
    )
    soft_ceiling = max(24, pool_size * 45) * 0.65
    if system_calls_today >= soft_ceiling:
        return False, "safety_floor_daily_budget_reached"

    summary = BaseAgent.get_quota_summary(db, user_id)
    for agent_key in ("course_builder_agent", "flashcard_agent"):
        info = summary.get(agent_key)
        if info and info["limit"] > 4 and info["remaining"] <= 1:
            return False, f"safety_floor_{agent_key}_headroom"
    return True, "ok"


def prewarm_cohort_study_kit(
    db: Session,
    user: User,
    dept_id: Optional[int],
    course_id: int,
) -> Dict[str, Any]:
    """Explicit Faculty/HOD action to warm RAG chunks, flashcards, lessons, and exam bank safely."""
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise ValueError("Course not found")

    # Step 1 (0 LLM tokens): Ensure syllabus & baseline RAG corpus are indexed in FTS5
    rag_chunks_indexed = 0
    docs = (
        db.query(SyllabusDocument)
        .filter(SyllabusDocument.course_id == course.id, SyllabusDocument.is_active.is_(True))
        .all()
    )
    parsed_units: List[Dict[str, Any]] = []
    for doc in docs:
        if doc.parsed_syllabus:
            rag_chunks_indexed += index_syllabus_document(db, doc)
            parsed_units.extend(_safe_json_loads(doc.parsed_syllabus.units_json, []))

    rag_chunks_indexed += sync_rag_corpus_baseline(db)

    flashcard_decks_warmed = 0
    lessons_warmed = 0
    exam_questions_warmed = 0
    stopped_reason = "completed"

    # Step 2: Pre-warm up to 2 uncached UnitFlashcardDecks from syllabus units or AI modules
    candidate_units: List[Tuple[str, List[str]]] = []
    for u in parsed_units:
        if isinstance(u, dict) and u.get("unit_title"):
            topics = [str(t) for t in (u.get("topics") or [])][:6]
            candidate_units.append((str(u["unit_title"]).strip(), topics))
    if not candidate_units:
        mods = (
            db.query(AiCourseModule)
            .filter(AiCourseModule.course_id == course.id)
            .order_by(AiCourseModule.module_order.asc())
            .all()
        )
        for mod in mods:
            candidate_units.append((mod.title, _safe_json_loads(mod.learning_objectives_json, [])[:5]))

    for unit_title, topics in candidate_units:
        if flashcard_decks_warmed >= 2:
            break
        existing_deck = (
            db.query(UnitFlashcardDeck)
            .filter(
                UnitFlashcardDeck.course_id == course.id,
                UnitFlashcardDeck.unit_title.ilike(unit_title),
            )
            .first()
        )
        if existing_deck:
            continue
        ok, reason = _prewarm_budget_ok(db, user.id)
        if not ok:
            stopped_reason = reason
            break
        try:
            fc_out = FlashcardAgent().run(
                {
                    "unit_title": unit_title,
                    "domain": course.domain,
                    "topics": topics or [course.domain],
                    "count": 6,
                },
                db=db,
                user_id=user.id,
            )
            db.add(
                UnitFlashcardDeck(
                    course_id=course.id,
                    domain=course.domain,
                    unit_title=unit_title[:220],
                    cards_json=json.dumps(fc_out.get("cards") or []),
                )
            )
            db.commit()
            flashcard_decks_warmed += 1
        except AIQuotaExceededError:
            stopped_reason = "quota_limit_reached"
            break
        except Exception:
            db.rollback()
            stopped_reason = "provider_busy_partial_save"
            break

    # Step 3: If AI Built Course, pre-generate up to 2 un-generated lessons cleanly
    if stopped_reason == "completed" and course.source_type == "ai_built":
        mods = (
            db.query(AiCourseModule)
            .filter(AiCourseModule.course_id == course.id)
            .order_by(AiCourseModule.module_order.asc(), AiCourseModule.id.asc())
            .all()
        )
        for mod in mods:
            if lessons_warmed >= 2 or stopped_reason != "completed":
                break
            for les in sorted(mod.lessons, key=lambda x: (x.lesson_order, x.id)):
                if lessons_warmed >= 2:
                    break
                if les.is_generated:
                    continue
                ok, reason = _prewarm_budget_ok(db, user.id)
                if not ok:
                    stopped_reason = reason
                    break
                try:
                    _, was_cached = ensure_lesson_generated(
                        db,
                        les,
                        mod,
                        course,
                        user_id=user.id,
                        student_id=None,
                        learning_style="Hands-on",
                    )
                    if not was_cached:
                        lessons_warmed += 1
                except AIQuotaExceededError:
                    stopped_reason = "quota_limit_reached"
                    break
                except Exception:
                    db.rollback()
                    stopped_reason = "provider_busy_partial_save"
                    break

    # Step 4: Pre-warm 1 blueprint question bank batch if sparse
    if stopped_reason == "completed":
        bp = (
            db.query(ExamBlueprint)
            .filter(
                ExamBlueprint.is_active.is_(True),
                (ExamBlueprint.course_id == course.id) | (ExamBlueprint.domain == course.domain),
            )
            .order_by((ExamBlueprint.course_id == course.id).desc(), ExamBlueprint.id.desc())
            .first()
        )
        if bp:
            existing_q_count = db.query(ExamQuestionBank).filter(ExamQuestionBank.blueprint_id == bp.id).count()
            if existing_q_count < 10:
                ok, reason = _prewarm_budget_ok(db, user.id)
                if not ok:
                    stopped_reason = reason
                else:
                    sections = _safe_json_loads(bp.pattern_spec_json, [])
                    if sections:
                        try:
                            gen = DynamicExamAgent().run(
                                {
                                    "domain": bp.domain,
                                    "topic_wish": f"{course.title} — {bp.description}",
                                    "semester": course.semester or 6,
                                    "target_role": "Industry Ready Engineer",
                                    "pattern_spec": sections,
                                    "seen_question_stems": [],
                                    "weak_skills": [],
                                },
                                db=db,
                                user_id=user.id,
                            )
                            for qp in gen.get("questions") or []:
                                db.add(
                                    ExamQuestionBank(
                                        blueprint_id=bp.id,
                                        domain=bp.domain,
                                        course_id=course.id,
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
                                exam_questions_warmed += 1
                            db.commit()
                        except AIQuotaExceededError:
                            stopped_reason = "quota_limit_reached"
                        except Exception:
                            db.rollback()
                            stopped_reason = "provider_busy_partial_save"

    return {
        "course_id": course.id,
        "course_title": course.title,
        "department_id": dept_id or course.department_id,
        "rag_chunks_indexed": rag_chunks_indexed,
        "flashcard_decks_warmed": flashcard_decks_warmed,
        "lessons_warmed": lessons_warmed,
        "exam_questions_warmed": exam_questions_warmed,
        "stopped_reason": stopped_reason,
        "key_pool_status": BaseAgent.get_key_pool_status(),
    }
