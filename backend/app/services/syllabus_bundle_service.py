import json
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.agents.faculty_agents import (
    SemesterSyllabusBundleAgent,
    log_faculty_agent_run,
    normalize_parsed_units,
)
from app.models.faculty_models import (
    AuditLog,
    CourseSkillMapping,
    FacultyCourseAssignment,
    FacultyProfile,
    ParsedSyllabus,
    SyllabusDocument,
)
from app.models.models import Course, Skill, StudentCourseEnrollment, StudentProfile, User
from app.models.university_models import Department
from app.services.rag_service import index_syllabus_document

UPLOAD_DIR = os.path.join("uploads", "syllabus")


def save_syllabus_file(content: bytes, filename: str) -> str:
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    safe_name = f"{uuid.uuid4().hex[:8]}_{os.path.basename(filename or 'syllabus.pdf')}"
    dest_path = os.path.join(UPLOAD_DIR, safe_name)
    with open(dest_path, "wb") as f:
        f.write(content)
    return dest_path


def serialize_syllabus_document(d: SyllabusDocument) -> Dict[str, Any]:
    ps = d.parsed_syllabus
    units_count = 0
    lessons_count = 0
    topics_count = 0
    if ps:
        try:
            units = normalize_parsed_units(json.loads(ps.units_json or "[]"))
            units_count = len(units)
            for u in units:
                lessons_count += len(u.get("lessons") or [])
                topics_count += len(u.get("topics") or [])
        except Exception:
            pass

    uploader_name = (
        d.uploaded_by_name
        or (d.faculty.user.full_name if d.faculty and d.faculty.user else None)
        or "Department Coordinator"
    )
    section_val = (d.section or "ALL").upper()
    return {
        "id": d.id,
        "course_id": d.course_id,
        "course_title": d.course.title if d.course else (ps.course_title if ps else ""),
        "department_id": d.department_id,
        "document_type": d.document_type,
        "file_name": d.file_name,
        "version_label": d.version_label,
        "academic_year": d.academic_year,
        "semester": d.semester,
        "section": section_val,
        "scope": "Shared Dept (All Sections)" if section_val == "ALL" else f"Section {section_val}",
        "parsing_status": d.parsing_status,
        "parsing_error": d.parsing_error,
        "notes": d.notes,
        "is_active": d.is_active,
        "is_confirmed": bool(ps and ps.confirmed_at),
        "uploaded_by": uploader_name,
        "uploaded_by_role": d.uploaded_by_role or "faculty",
        "units_count": units_count,
        "lessons_count": lessons_count,
        "topics_count": topics_count,
        "created_at": d.created_at.isoformat(),
    }


def serialize_syllabus_detail(doc: SyllabusDocument) -> Dict[str, Any]:
    ps = doc.parsed_syllabus
    norm_units = normalize_parsed_units(json.loads(ps.units_json or "[]")) if ps else []
    section_val = (doc.section or "ALL").upper()
    return {
        "document": {
            "id": doc.id,
            "course_id": doc.course_id,
            "course_title": doc.course.title if doc.course else (ps.course_title if ps else ""),
            "department_id": doc.department_id,
            "file_name": doc.file_name,
            "version_label": doc.version_label,
            "academic_year": doc.academic_year,
            "semester": doc.semester,
            "section": section_val,
            "scope": "Shared Dept (All Sections)" if section_val == "ALL" else f"Section {section_val}",
            "uploaded_by": doc.uploaded_by_name or "Faculty",
            "uploaded_by_role": doc.uploaded_by_role or "faculty",
            "parsing_status": doc.parsing_status,
            "is_confirmed": bool(ps and ps.confirmed_at),
            "confirmed_at": ps.confirmed_at.isoformat() if ps and ps.confirmed_at else None,
        },
        "parsed": {
            "course_title": ps.course_title if ps else "",
            "course_code": ps.course_code if ps else "",
            "credits": ps.credits if ps else 4,
            "outcomes": json.loads(ps.outcomes_json or "[]") if ps else [],
            "units": norm_units,
            "labs": json.loads(ps.labs_json or "[]") if ps else [],
            "references": json.loads(ps.references_json or "[]") if ps else [],
            "assessment_structure": json.loads(ps.assessment_structure_json or "{}") if ps else {},
            "confidence": json.loads(ps.confidence_json or "{}") if ps else {},
        },
    }


def _find_or_create_department_course(
    db: Session,
    dept: Department,
    semester: int,
    subj: Dict[str, Any],
) -> Course:
    code = (subj.get("course_code") or "").strip().upper()
    raw_title = (subj.get("course_title") or "Untitled Course").strip()
    full_title = raw_title if (code and raw_title.upper().startswith(code)) else (f"{code}: {raw_title}" if code else raw_title)

    # Prefer course already linked to this department
    course = None
    if code:
        course = (
            db.query(Course)
            .filter(Course.department_id == dept.id, Course.title.ilike(f"{code}%"))
            .first()
        )
    if not course:
        course = (
            db.query(Course)
            .filter(Course.department_id == dept.id, Course.title.ilike(f"%{raw_title}%"))
            .first()
        )
    if not course and code:
        course = db.query(Course).filter(Course.title.ilike(f"{code}:%")).first()
    if not course:
        course = db.query(Course).filter(Course.title.ilike(full_title)).first()

    skills = [s.strip() for s in (subj.get("skills") or []) if s and s.strip()]
    skills_csv = ", ".join(skills) if skills else subj.get("domain", "Core Computing")
    year_num = (semester + 1) // 2
    level = "Beginner" if year_num == 1 else ("Intermediate" if year_num == 2 else "Advanced")

    if course:
        if course.department_id is None:
            course.department_id = dept.id
        if course.semester is None:
            course.semester = semester
        existing_skills = [x.strip() for x in (course.skills_csv or "").split(",") if x.strip()]
        merged_skills = list(dict.fromkeys(existing_skills + skills))
        if merged_skills:
            course.skills_csv = ", ".join(merged_skills[:15])
        course.status = "Active"
    else:
        course = Course(
            title=full_title[:200],
            provider=f"{dept.code} Department Syllabus",
            description=f"University Semester {semester} curriculum for {dept.name} ({full_title}).",
            domain=subj.get("domain") or "Core Computing",
            level=level,
            duration=f"Semester {semester} ({int(subj.get('credits') or 4)} Credits)",
            price_type="free",
            price=0.0,
            url=f"https://nexora.edu/curriculum/{dept.code.lower()}/sem-{semester}",
            thumbnail_url="",
            skills_csv=skills_csv,
            source_type="syllabus",
            department_id=dept.id,
            semester=semester,
            rating=4.8,
            status="Active",
        )
        db.add(course)
        db.flush()

    # Upsert AI-suggested CourseSkillMapping rows for Unit topics/skills
    existing_skill_ids = {
        m.skill_id
        for m in db.query(CourseSkillMapping).filter(CourseSkillMapping.course_id == course.id).all()
    }
    first_unit_name = subj["units"][0]["unit"] if subj.get("units") else f"Semester {semester} Core"
    for sk_name in skills[:8]:
        sk = db.query(Skill).filter(Skill.name.ilike(sk_name)).first()
        if not sk:
            sk = Skill(name=sk_name[:100], category="Technical")
            db.add(sk)
            db.flush()
        if sk.id not in existing_skill_ids:
            db.add(
                CourseSkillMapping(
                    course_id=course.id,
                    unit_or_topic=first_unit_name[:180],
                    skill_id=sk.id,
                    mapping_source="AI Semester Bundle",
                    confidence_score=0.90,
                    verification_status="Suggested",
                )
            )
            existing_skill_ids.add(sk.id)

    return course


def ingest_semester_syllabus_bundle(
    db: Session,
    uploader: User,
    faculty_profile: Optional[FacultyProfile],
    dept: Department,
    semester: int,
    academic_year: str,
    file_name: str,
    file_path: str,
    version_label: str = "v1.0",
    notes: str = "",
    auto_confirm: bool = False,
    uploader_role_label: Optional[str] = None,
) -> Dict[str, Any]:
    """Parse an entire semester syllabus booklet (PDF/DOCX/DOC/Image/Handwritten) into shared dept courses."""
    agent_in = {
        "file_path": file_path,
        "file_name": file_name,
        "semester": semester,
        "department_name": dept.name,
        "academic_year": academic_year,
    }
    bundle_out = SemesterSyllabusBundleAgent().run(agent_in)
    log_faculty_agent_run(db, "semester_syllabus_bundle_agent", uploader.id, agent_in, bundle_out)

    role_tag = uploader_role_label or uploader.role or "faculty"
    created_docs: List[Dict[str, Any]] = []
    now_utc = datetime.now(timezone.utc)

    for subj in bundle_out.get("subjects", []):
        course = _find_or_create_department_course(db, dept, semester, subj)

        # Archive prior active shared doc only for the exact same (course, dept, semester, ALL, version_label)
        dup_q = (
            db.query(SyllabusDocument)
            .filter(
                SyllabusDocument.course_id == course.id,
                SyllabusDocument.semester == semester,
                SyllabusDocument.section == "ALL",
                SyllabusDocument.version_label == version_label,
                SyllabusDocument.is_active.is_(True),
            )
        )
        if dept.id:
            dup_q = dup_q.filter(
                (SyllabusDocument.department_id == dept.id) | (SyllabusDocument.department_id.is_(None))
            )
        for old_doc in dup_q.all():
            old_doc.is_active = False

        doc = SyllabusDocument(
            course_id=course.id,
            faculty_id=faculty_profile.id if faculty_profile else None,
            department_id=dept.id,
            uploaded_by_user_id=uploader.id,
            uploaded_by_name=uploader.full_name,
            uploaded_by_role=role_tag,
            document_type="Syllabus",
            file_name=file_name,
            file_path=file_path,
            version_label=version_label,
            academic_year=academic_year,
            semester=semester,
            section="ALL",
            parsing_status="Parsed",
            notes=notes,
            is_active=True,
        )
        db.add(doc)
        db.flush()

        ps = ParsedSyllabus(
            document_id=doc.id,
            course_title=subj.get("course_title") or course.title,
            course_code=subj.get("course_code") or f"SEM{semester}",
            credits=int(subj.get("credits") or 4),
            outcomes_json=json.dumps(subj.get("outcomes") or []),
            units_json=json.dumps(subj.get("units") or []),
            labs_json=json.dumps(subj.get("labs") or []),
            references_json=json.dumps(subj.get("references") or []),
            assessment_structure_json=json.dumps(
                {"internal_cie": "30%", "lab_practical": "20%", "end_semester_exam": "50%"}
            ),
            confidence_json=json.dumps(subj.get("confidence") or {}),
            confirmed_by=uploader.id if auto_confirm else None,
            confirmed_at=now_utc if auto_confirm else None,
        )
        db.add(ps)
        db.flush()

        units_list = subj.get("units") or []
        created_docs.append(
            {
                "document_id": doc.id,
                "course_id": course.id,
                "course_code": ps.course_code,
                "course_title": course.title,
                "domain": course.domain,
                "credits": ps.credits,
                "units_count": len(units_list),
                "lessons_count": sum(len(u.get("lessons") or []) for u in units_list),
                "topics_count": sum(len(u.get("topics") or []) for u in units_list),
                "is_confirmed": bool(auto_confirm),
            }
        )

    db.add(
        AuditLog(
            user_id=uploader.id,
            role=role_tag,
            action=f"Uploaded Semester {semester} Shared Syllabus Bundle ({len(created_docs)} subjects)",
            entity_type="department",
            entity_id=dept.id,
            new_value_json=json.dumps(
                {"file_name": file_name, "semester": semester, "subjects_count": len(created_docs)},
                default=str,
            ),
        )
    )
    db.commit()

    for item in created_docs:
        try:
            doc_obj = db.query(SyllabusDocument).filter(SyllabusDocument.id == item["document_id"]).first()
            if doc_obj:
                index_syllabus_document(db, doc_obj)
        except Exception:
            pass

    return {
        "semester": semester,
        "academic_year": academic_year,
        "department": {"id": dept.id, "name": dept.name, "code": dept.code},
        "extraction_method": bundle_out.get("extraction_method"),
        "vision_pages_used": bundle_out.get("vision_pages_used", 0),
        "pages_processed": bundle_out.get("pages_processed", 1),
        "department_summary": bundle_out.get("department_summary", ""),
        "subjects_count": len(created_docs),
        "documents": created_docs,
    }


def sync_semester_student_enrollments(db: Session, dept_id: int, semester: int) -> None:
    """Sync StudentCourseEnrollment rows for all students in a department semester across sections."""
    dept_faculty_ids = [
        fp.id
        for fp in db.query(FacultyProfile).filter(FacultyProfile.department_id == dept_id).all()
    ]
    if not dept_faculty_ids:
        return
    assignments = (
        db.query(FacultyCourseAssignment)
        .filter(
            FacultyCourseAssignment.faculty_id.in_(dept_faculty_ids),
            FacultyCourseAssignment.semester == semester,
        )
        .all()
    )
    if not assignments:
        return
    students = (
        db.query(StudentProfile)
        .filter(StudentProfile.department_id == dept_id, StudentProfile.semester == semester)
        .all()
    )
    for sp in students:
        stu_sec = (sp.section or "A").upper()
        existing_cids = {
            e.course_id
            for e in db.query(StudentCourseEnrollment)
            .filter(StudentCourseEnrollment.student_id == sp.id, StudentCourseEnrollment.semester == semester)
            .all()
        }
        for a in assignments:
            if (a.section or "A").upper() == stu_sec and a.course_id not in existing_cids:
                db.add(
                    StudentCourseEnrollment(
                        student_id=sp.id,
                        course_id=a.course_id,
                        section=a.section,
                        semester=a.semester,
                        academic_year=a.academic_year,
                    )
                )
                existing_cids.add(a.course_id)
    db.commit()
