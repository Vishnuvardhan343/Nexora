import csv
import io
import json
import os
import secrets
import string
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agents.interest_report_agent import StudentInterestReportAgent
from app.agents.base import AIQuotaExceededError
from app.agents.university_agents import TrainingApprovalAgent
from app.auth.security import get_password_hash, require_role
from app.database import get_db
from app.models.admin_models import DataImportJob
from app.models.faculty_models import (
    AuditLog,
    FacultyCourseAssignment,
    FacultyProfile,
    FacultyTrainingRequest,
    StudentInterestLog,
    SyllabusDocument,
)
from app.models.learning_models import LearningResource
from app.models.models import Course, ExamAttempt, StudentCourseEnrollment, StudentProfile, User
from app.models.university_models import Department
from app.services.course_builder_service import prewarm_cohort_study_kit
from app.services.faculty_pdf_service import generate_credentials_pdf
from app.services.rag_service import index_curated_resource
from app.services.syllabus_bundle_service import (
    ingest_semester_syllabus_bundle,
    save_syllabus_file,
    serialize_syllabus_detail,
    serialize_syllabus_document,
)

router = APIRouter(prefix="/api/hod", tags=["HOD"])


def _gen_temp_password(length: int = 8) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def _parse_csv(raw: bytes) -> List[Dict[str, str]]:
    text_str = raw.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text_str))
    return [{(k or "").strip().lower(): (v or "").strip() for k, v in row.items()} for row in reader]


def _get_hod_department(hod: User, db: Session) -> Department:
    dept = None
    if hod.department_id:
        dept = db.query(Department).filter(Department.id == hod.department_id).first()
    if not dept:
        dept = db.query(Department).filter(Department.hod_user_id == hod.id).first()
    if not dept and hod.department:
        dept = db.query(Department).filter(Department.name == hod.department).first()
    if not dept:
        raise HTTPException(status_code=400, detail="No department/branch is assigned to this HOD account.")
    return dept


def _sync_student_enrollments(db: Session, student: StudentProfile, dept_id: int) -> None:
    """Keep StudentCourseEnrollment aligned with FacultyCourseAssignment for this student's semester & section."""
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
            FacultyCourseAssignment.semester == student.semester,
            FacultyCourseAssignment.section == (student.section or "A"),
        )
        .all()
    )
    existing_course_ids = {
        e.course_id
        for e in db.query(StudentCourseEnrollment)
        .filter(
            StudentCourseEnrollment.student_id == student.id,
            StudentCourseEnrollment.semester == student.semester,
        )
        .all()
    }
    for a in assignments:
        if a.course_id not in existing_course_ids:
            db.add(
                StudentCourseEnrollment(
                    student_id=student.id,
                    course_id=a.course_id,
                    section=a.section,
                    semester=a.semester,
                    academic_year=a.academic_year,
                )
            )
            existing_course_ids.add(a.course_id)


class CourseAssignmentCreate(BaseModel):
    faculty_profile_id: int
    course_id: int
    section: str = "A"
    semester: int = 6
    academic_year: str = "2026-2027"
    replace_existing: bool = True


class BulkCourseAssignmentRequest(BaseModel):
    items: List[CourseAssignmentCreate]


class SemesterSyllabusPasteRequest(BaseModel):
    semester: int
    academic_year: str = "2026-2027"
    version_label: str = "v1.0"
    notes: str = ""
    auto_confirm: bool = False
    syllabus_text: str


class SectionMentorAssignRequest(BaseModel):
    faculty_profile_id: int
    semester: int
    section: str = "A"


@router.get("/dashboard")
def get_hod_dashboard(
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    faculty_count = db.query(FacultyProfile).filter(
        (FacultyProfile.department_id == dept.id) | (FacultyProfile.hod_user_id == current_user.id)
    ).count()
    student_count = db.query(StudentProfile).filter(StudentProfile.department_id == dept.id).count()
    assignments_count = (
        db.query(FacultyCourseAssignment)
        .join(FacultyProfile, FacultyCourseAssignment.faculty_id == FacultyProfile.id)
        .filter(FacultyProfile.department_id == dept.id)
        .count()
    )
    recent_imports = (
        db.query(DataImportJob)
        .filter(DataImportJob.uploaded_by == current_user.id)
        .order_by(DataImportJob.created_at.desc())
        .limit(5)
        .all()
    )
    return {
        "hod_name": current_user.full_name,
        "department": {"id": dept.id, "name": dept.name, "code": dept.code, "institution": dept.institution},
        "kpis": {
            "faculty_count": faculty_count,
            "student_count": student_count,
            "course_assignments": assignments_count,
        },
        "recent_imports": [
            {
                "id": j.id,
                "import_type": j.import_type,
                "file_name": j.file_name,
                "status": j.status,
                "total_rows": j.total_rows,
                "successful_rows": j.successful_rows,
                "failed_rows": j.failed_rows,
                "created_at": j.created_at.isoformat(),
            }
            for j in recent_imports
        ],
    }


@router.get("/faculty")
def list_department_faculty(
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    profiles = (
        db.query(FacultyProfile)
        .filter((FacultyProfile.department_id == dept.id) | (FacultyProfile.hod_user_id == current_user.id))
        .all()
    )
    results = []
    for fp in profiles:
        u = fp.user
        if not u:
            continue
        mentee_count = db.query(StudentProfile).filter(StudentProfile.mentor_faculty_id == fp.id).count()
        results.append(
            {
                "id": fp.id,
                "user_id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "college_id": u.college_id,
                "designation": fp.designation,
                "status": u.status,
                "must_change_password": u.must_change_password,
                "mentee_count": mentee_count,
                "assignments": [
                    {
                        "id": a.id,
                        "course_id": a.course_id,
                        "course_title": a.course.title if a.course else "",
                        "section": a.section,
                        "semester": a.semester,
                    }
                    for a in fp.assignments
                ],
            }
        )
    return results


@router.get("/students")
def list_department_students(
    year: Optional[int] = Query(default=None),
    section: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    query = db.query(StudentProfile).filter(StudentProfile.department_id == dept.id)
    if section and section.upper() != "ALL":
        query = query.filter(StudentProfile.section == section.strip().upper())
    students = query.all()
    faculty_map = {
        fp.id: fp
        for fp in db.query(FacultyProfile).filter(FacultyProfile.department_id == dept.id).all()
    }
    results = []
    for sp in students:
        u = sp.user
        if not u:
            continue
        stu_year = (sp.semester + 1) // 2
        if year and stu_year != year:
            continue
        mentor = faculty_map.get(sp.mentor_faculty_id) if sp.mentor_faculty_id else None
        results.append(
            {
                "id": sp.id,
                "user_id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "college_id": u.college_id,
                "degree": sp.degree,
                "year": stu_year,
                "semester": sp.semester,
                "section": sp.section or "A",
                "graduation_year": sp.graduation_year,
                "status": u.status,
                "must_change_password": u.must_change_password,
                "mentor_faculty_name": mentor.user.full_name if mentor and mentor.user else None,
                "mentor_faculty_college_id": mentor.user.college_id if mentor and mentor.user else None,
                "enrolled_courses_count": len(sp.course_enrollments),
            }
        )
    return results


@router.get("/faculty/template")
def download_faculty_csv_template(current_user: User = Depends(require_role(["hod"]))):
    """Download a clean CSV template for uploading faculty."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["full_name", "email", "college_id", "designation", "status", "temp_password"])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="faculty_batch_template.csv"'},
    )


@router.get("/export/faculty")
def export_faculty_csv(
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    profiles = (
        db.query(FacultyProfile)
        .filter((FacultyProfile.department_id == dept.id) | (FacultyProfile.hod_user_id == current_user.id))
        .all()
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["full_name", "email", "college_id", "designation", "status", "temp_password"])
    for fp in profiles:
        if fp.user:
            writer.writerow([fp.user.full_name, fp.user.email, fp.user.college_id, fp.designation, fp.user.status, ""])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{dept.code}_faculty_sync.csv"'},
    )


@router.get("/students/template")
def download_student_csv_template(current_user: User = Depends(require_role(["hod"]))):
    """Download a clean CSV template for uploading students by Year and Section."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "full_name",
        "email",
        "college_id",
        "degree",
        "graduation_year",
        "mentor_faculty_identifier",
        "status",
        "temp_password",
    ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="student_batch_template.csv"'},
    )


@router.get("/export/students")
def export_students_csv(
    year: Optional[int] = Query(default=None),
    section: Optional[str] = Query(default=None),
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    query = db.query(StudentProfile).filter(StudentProfile.department_id == dept.id)
    if section and section.upper() != "ALL":
        query = query.filter(StudentProfile.section == section.strip().upper())
    students = query.all()
    faculty_map = {fp.id: fp for fp in db.query(FacultyProfile).filter(FacultyProfile.department_id == dept.id).all()}
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "full_name",
        "email",
        "college_id",
        "degree",
        "year",
        "semester",
        "section",
        "graduation_year",
        "mentor_faculty_identifier",
        "status",
        "temp_password",
    ])
    for sp in students:
        stu_year = (sp.semester + 1) // 2
        if year and stu_year != year:
            continue
        if sp.user:
            mentor = faculty_map.get(sp.mentor_faculty_id) if sp.mentor_faculty_id else None
            mentor_cid = mentor.user.college_id if mentor and mentor.user else ""
            writer.writerow([
                sp.user.full_name,
                sp.user.email,
                sp.user.college_id,
                sp.degree,
                stu_year,
                sp.semester,
                sp.section or "A",
                sp.graduation_year,
                mentor_cid,
                sp.user.status,
                "",
            ])
    suffix = f"_Y{year}" if year else ""
    suffix += f"_Sec{section.upper()}" if (section and section.upper() != "ALL") else ""
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{dept.code}{suffix}_students_sync.csv"'},
    )


@router.post("/import/faculty")
async def import_faculty_csv(
    file: UploadFile = File(...),
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """Idempotent UPSERT CSV import for Faculty, auto-linked to the logged-in HOD and their branch."""
    dept = _get_hod_department(current_user, db)
    rows = _parse_csv(await file.read())
    created, updated = 0, 0
    errors: List[Dict[str, Any]] = []
    generated_credentials: List[Dict[str, str]] = []

    for idx, row in enumerate(rows, start=1):
        try:
            full_name = row.get("full_name", "")
            email = row.get("email", "").lower()
            college_id = row.get("college_id", "")
            if not full_name or not email or not college_id:
                errors.append({"row": idx, "error": "Missing required field (full_name, email, or college_id)."})
                continue
            if "@" not in email:
                errors.append({"row": idx, "error": f"Invalid email '{email}'."})
                continue

            designation = row.get("designation") or "Assistant Professor"
            raw_status = (row.get("status") or "Active").strip().lower()
            row_status = "Inactive" if raw_status == "inactive" else "Active"
            existing = db.query(User).filter((User.college_id == college_id) | (User.email == email)).first()

            if existing:
                if existing.role != "faculty":
                    errors.append({"row": idx, "error": f"User {college_id} exists with role '{existing.role}'."})
                    continue
                if existing.department_id and existing.department_id != dept.id:
                    errors.append({"row": idx, "error": f"Faculty {college_id} belongs to another department."})
                    continue
                existing.full_name = full_name
                existing.email = email
                existing.department = dept.name
                existing.department_id = dept.id
                existing.institution = current_user.institution or dept.institution
                existing.institution_id = current_user.institution_id or dept.institution_id
                existing.status = row_status
                csv_temp_pw = (row.get("temp_password") or row.get("password") or "").strip()
                if existing.must_change_password and csv_temp_pw:
                    existing.password_hash = get_password_hash(csv_temp_pw)
                fp = db.query(FacultyProfile).filter(FacultyProfile.user_id == existing.id).first()
                if not fp:
                    fp = FacultyProfile(user_id=existing.id)
                    db.add(fp)
                fp.designation = designation
                fp.college = existing.institution or ""
                fp.department = dept.name
                fp.department_id = dept.id
                fp.hod_user_id = current_user.id
                updated += 1
            else:
                csv_temp_pw = (row.get("temp_password") or row.get("password") or "").strip()
                temp_pw = csv_temp_pw or _gen_temp_password()
                u = User(
                    full_name=full_name,
                    email=email,
                    college_id=college_id,
                    password_hash=get_password_hash(temp_pw),
                    role="faculty",
                    department=dept.name,
                    institution=current_user.institution or dept.institution,
                    institution_id=current_user.institution_id or dept.institution_id,
                    department_id=dept.id,
                    must_change_password=True,
                    status=row_status,
                )
                db.add(u)
                db.flush()
                db.add(
                    FacultyProfile(
                        user_id=u.id,
                        designation=designation,
                        college=u.institution or "",
                        department=dept.name,
                        department_id=dept.id,
                        hod_user_id=current_user.id,
                    )
                )
                generated_credentials.append(
                    {
                        "role": "Faculty",
                        "full_name": full_name,
                        "email": email,
                        "college_id": college_id,
                        "department": dept.name,
                        "batch": designation,
                        "temp_password": temp_pw,
                    }
                )
                created += 1
        except Exception as exc:
            errors.append({"row": idx, "error": str(exc)})

    job = DataImportJob(
        import_type="HOD Faculty Sync",
        file_name=file.filename or "faculty.csv",
        uploaded_by=current_user.id,
        status="Completed" if not errors else "Completed with Errors",
        total_rows=len(rows),
        successful_rows=created + updated,
        failed_rows=len(errors),
        error_report_json=json.dumps(errors),
        completed_at=datetime.now(timezone.utc),
    )
    db.add(job)
    db.add(AuditLog(user_id=current_user.id, role="hod", action="Synced Faculty CSV", entity_type="department", entity_id=dept.id))
    db.commit()
    return {
        "job_id": job.id,
        "created": created,
        "updated": updated,
        "failed": len(errors),
        "errors": errors,
        "generated_credentials": generated_credentials,
    }


@router.post("/import/students")
async def import_students_csv(
    file: UploadFile = File(...),
    year: Optional[int] = Form(default=None),
    semester: Optional[int] = Form(default=None),
    section: Optional[str] = Form(default=None),
    default_mentor_identifier: Optional[str] = Form(default=None),
    apply_batch_to_all: bool = Form(default=True),
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """Idempotent UPSERT CSV import for Students grouped by Year, Semester, and Section."""
    dept = _get_hod_department(current_user, db)
    rows = _parse_csv(await file.read())
    created, updated = 0, 0
    errors: List[Dict[str, Any]] = []
    generated_credentials: List[Dict[str, str]] = []

    batch_semester: Optional[int] = None
    if semester is not None and 1 <= semester <= 12:
        batch_semester = semester
    elif year is not None and 1 <= year <= 4:
        batch_semester = (year * 2) - 1

    batch_section = section.strip().upper() if (section and section.strip()) else None
    batch_mentor = (default_mentor_identifier or "").strip()

    for idx, row in enumerate(rows, start=1):
        try:
            full_name = row.get("full_name", "")
            email = row.get("email", "").lower()
            college_id = row.get("college_id", "")
            if not full_name or not email or not college_id:
                errors.append({"row": idx, "error": "Missing required field (full_name, email, or college_id)."})
                continue
            if "@" not in email:
                errors.append({"row": idx, "error": f"Invalid email '{email}'."})
                continue

            mentor_ident = row.get("mentor_faculty_identifier") or row.get("faculty_identifier") or batch_mentor
            mentor_fp_id: Optional[int] = None
            if mentor_ident:
                mentor_user = (
                    db.query(User)
                    .filter(
                        User.role == "faculty",
                        (User.college_id == mentor_ident) | (User.email == mentor_ident.lower()),
                    )
                    .first()
                )
                if not mentor_user:
                    errors.append({"row": idx, "error": f"Faculty '{mentor_ident}' not found. Import Faculty CSV first."})
                    continue
                mentor_fp = db.query(FacultyProfile).filter(FacultyProfile.user_id == mentor_user.id).first()
                if not mentor_fp or (mentor_fp.department_id != dept.id and mentor_fp.hod_user_id != current_user.id):
                    errors.append({"row": idx, "error": f"Faculty '{mentor_ident}' does not belong to {dept.code}."})
                    continue
                mentor_fp_id = mentor_fp.id

            degree = row.get("degree") or "B.Tech"
            row_sem_raw = row.get("semester")
            row_year_raw = row.get("year")
            if apply_batch_to_all and batch_semester is not None:
                resolved_semester = batch_semester
            elif row_sem_raw:
                resolved_semester = int(row_sem_raw)
            elif row_year_raw:
                resolved_semester = (int(row_year_raw) * 2) - 1
            elif batch_semester is not None:
                resolved_semester = batch_semester
            else:
                resolved_semester = 1

            row_sec_raw = (row.get("section") or "").strip().upper()
            if apply_batch_to_all and batch_section:
                resolved_section = batch_section
            else:
                resolved_section = row_sec_raw or batch_section or "A"

            semester = resolved_semester
            section = resolved_section
            grad_year = int(row.get("graduation_year") or 2027)
            raw_status = (row.get("status") or "Active").strip().lower()
            row_status = "Inactive" if raw_status == "inactive" else "Active"

            existing = db.query(User).filter((User.college_id == college_id) | (User.email == email)).first()
            if existing:
                if existing.role != "student":
                    errors.append({"row": idx, "error": f"User {college_id} exists with role '{existing.role}'."})
                    continue
                if existing.department_id and existing.department_id != dept.id:
                    errors.append({"row": idx, "error": f"Student {college_id} belongs to another department."})
                    continue
                existing.full_name = full_name
                existing.email = email
                existing.department = dept.name
                existing.department_id = dept.id
                existing.institution = current_user.institution or dept.institution
                existing.institution_id = current_user.institution_id or dept.institution_id
                existing.status = row_status
                csv_temp_pw = (row.get("temp_password") or row.get("password") or "").strip()
                if existing.must_change_password and csv_temp_pw:
                    existing.password_hash = get_password_hash(csv_temp_pw)

                sp = db.query(StudentProfile).filter(StudentProfile.user_id == existing.id).first()
                if not sp:
                    sp = StudentProfile(user_id=existing.id)
                    db.add(sp)
                    db.flush()
                sp.college = existing.institution or ""
                sp.degree = degree
                sp.branch = dept.name
                sp.department_id = dept.id
                sp.semester = semester
                sp.section = section
                sp.graduation_year = grad_year
                if mentor_fp_id is not None:
                    sp.mentor_faculty_id = mentor_fp_id
                _sync_student_enrollments(db, sp, dept.id)
                updated += 1
            else:
                csv_temp_pw = (row.get("temp_password") or row.get("password") or "").strip()
                temp_pw = csv_temp_pw or _gen_temp_password()
                u = User(
                    full_name=full_name,
                    email=email,
                    college_id=college_id,
                    password_hash=get_password_hash(temp_pw),
                    role="student",
                    department=dept.name,
                    institution=current_user.institution or dept.institution,
                    institution_id=current_user.institution_id or dept.institution_id,
                    department_id=dept.id,
                    must_change_password=True,
                    status=row_status,
                )
                db.add(u)
                db.flush()
                sp = StudentProfile(
                    user_id=u.id,
                    college=u.institution or "",
                    degree=degree,
                    branch=dept.name,
                    department_id=dept.id,
                    semester=semester,
                    section=section,
                    graduation_year=grad_year,
                    mentor_faculty_id=mentor_fp_id,
                )
                db.add(sp)
                db.flush()
                _sync_student_enrollments(db, sp, dept.id)
                stu_year = (semester + 1) // 2
                generated_credentials.append(
                    {
                        "role": "Student",
                        "full_name": full_name,
                        "email": email,
                        "college_id": college_id,
                        "department": dept.name,
                        "batch": f"Year {stu_year} • Sem {semester} • Sec {section}",
                        "temp_password": temp_pw,
                    }
                )
                created += 1
        except Exception as exc:
            errors.append({"row": idx, "error": str(exc)})

    job = DataImportJob(
        import_type="HOD Student Sync",
        file_name=file.filename or "students.csv",
        uploaded_by=current_user.id,
        status="Completed" if not errors else "Completed with Errors",
        total_rows=len(rows),
        successful_rows=created + updated,
        failed_rows=len(errors),
        error_report_json=json.dumps(errors),
        completed_at=datetime.now(timezone.utc),
    )
    db.add(job)
    db.add(AuditLog(user_id=current_user.id, role="hod", action="Synced Student CSV", entity_type="department", entity_id=dept.id))
    db.commit()
    return {
        "job_id": job.id,
        "created": created,
        "updated": updated,
        "failed": len(errors),
        "errors": errors,
        "generated_credentials": generated_credentials,
    }


@router.get("/courses")
def list_courses_for_assignment(
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    courses = (
        db.query(Course)
        .filter(
            Course.status == "Active",
            (Course.department_id == dept.id) | (Course.department_id.is_(None)),
        )
        .order_by(Course.semester.asc().nullslast(), Course.id.asc())
        .all()
    )
    return [
        {
            "id": c.id,
            "title": c.title,
            "domain": c.domain,
            "level": c.level,
            "semester": c.semester,
            "department_id": c.department_id,
        }
        for c in courses
    ]


@router.get("/section-mentors")
def list_section_mentors(
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """List Year/Semester/Section student cohorts with assigned Section Mentors and semester syllabus status."""
    dept = _get_hod_department(current_user, db)
    students = db.query(StudentProfile).filter(StudentProfile.department_id == dept.id).all()
    faculty_map = {
        fp.id: fp
        for fp in db.query(FacultyProfile).filter(
            (FacultyProfile.department_id == dept.id) | (FacultyProfile.hod_user_id == current_user.id)
        ).all()
    }
    docs = (
        db.query(SyllabusDocument)
        .filter(SyllabusDocument.department_id == dept.id, SyllabusDocument.is_active.is_(True))
        .all()
    )
    docs_by_sem: Dict[int, List[SyllabusDocument]] = {}
    for d in docs:
        docs_by_sem.setdefault(d.semester, []).append(d)

    dept_stu_ids = [s.id for s in students]
    doubt_logs = (
        db.query(StudentInterestLog)
        .filter(
            StudentInterestLog.student_id.in_(dept_stu_ids),
            StudentInterestLog.source_type == "doubt",
        )
        .all()
        if dept_stu_ids
        else []
    )
    doubts_by_sem: Dict[int, Dict[str, int]] = {}
    for dl in doubt_logs:
        sem_map = doubts_by_sem.setdefault(dl.semester or 1, {})
        topic = (dl.topic_wish or "General").strip()
        sem_map[topic] = sem_map.get(topic, 0) + 1

    cohorts: Dict[tuple, Dict[str, Any]] = {}
    for sp in students:
        sem = sp.semester or 1
        sec = (sp.section or "A").upper()
        key = (sem, sec)
        if key not in cohorts:
            cohorts[key] = {
                "year": (sem + 1) // 2,
                "semester": sem,
                "section": sec,
                "student_count": 0,
                "mentor_counts": {},
            }
        cohorts[key]["student_count"] += 1
        if sp.mentor_faculty_id:
            cohorts[key]["mentor_counts"][sp.mentor_faculty_id] = cohorts[key]["mentor_counts"].get(sp.mentor_faculty_id, 0) + 1

    result = []
    for (sem, sec), data in sorted(cohorts.items()):
        primary_mentor_id = None
        if data["mentor_counts"]:
            primary_mentor_id = max(data["mentor_counts"].items(), key=lambda kv: kv[1])[0]
        mentor_fp = faculty_map.get(primary_mentor_id) if primary_mentor_id else None
        sem_docs = docs_by_sem.get(sem, [])
        sem_doubts = doubts_by_sem.get(sem, {})
        top_doubt = max(sem_doubts.items(), key=lambda kv: kv[1])[0] if sem_doubts else None
        result.append(
            {
                "year": data["year"],
                "semester": sem,
                "section": sec,
                "student_count": data["student_count"],
                "mentor_faculty_id": primary_mentor_id,
                "mentor_name": mentor_fp.user.full_name if mentor_fp and mentor_fp.user else None,
                "mentor_college_id": mentor_fp.user.college_id if mentor_fp and mentor_fp.user else None,
                "semester_syllabus_count": len(sem_docs),
                "confirmed_syllabus_count": sum(1 for d in sem_docs if d.parsed_syllabus and d.parsed_syllabus.confirmed_at),
                "doubt_count": sum(sem_doubts.values()),
                "top_doubt_topic": top_doubt,
            }
        )
    return result


@router.get("/resources")
def hod_list_department_resources(
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    rows = (
        db.query(LearningResource)
        .filter(
            LearningResource.status == "Active",
            (LearningResource.department_id == dept.id) | (LearningResource.source_scope.in_(["faculty", "student_shared"])),
        )
        .order_by(LearningResource.upvotes.desc(), LearningResource.created_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "title": r.title,
            "url": r.url,
            "domain": r.domain,
            "resource_type": r.resource_type,
            "source_scope": r.source_scope,
            "upvotes": r.upvotes,
            "is_verified": r.is_verified,
        }
        for r in rows
    ]


@router.post("/resources/{resource_id}/promote")
def hod_promote_resource(
    resource_id: int,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    r = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Learning resource not found.")
    r.source_scope = "curated"
    r.department_id = dept.id
    r.is_verified = True
    db.add(AuditLog(user_id=current_user.id, role="hod", action=f"Promoted Official Resource: {r.title}", entity_type="learning_resource", entity_id=r.id))
    db.commit()
    try:
        index_curated_resource(db, r)
    except Exception:
        pass
    return {"id": r.id, "source_scope": r.source_scope}


@router.post("/section-mentors")
def assign_section_mentor(
    payload: SectionMentorAssignRequest,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """Assign a Faculty Mentor to every student in a (Semester, Section) cohort."""
    dept = _get_hod_department(current_user, db)
    fp = db.query(FacultyProfile).filter(FacultyProfile.id == payload.faculty_profile_id).first()
    if not fp or (fp.department_id != dept.id and fp.hod_user_id != current_user.id):
        raise HTTPException(status_code=404, detail="Faculty member not found in your department.")

    section = payload.section.strip().upper() or "A"
    students = (
        db.query(StudentProfile)
        .filter(
            StudentProfile.department_id == dept.id,
            StudentProfile.semester == payload.semester,
            StudentProfile.section == section,
        )
        .all()
    )
    if not students:
        raise HTTPException(
            status_code=404,
            detail=f"No students found in Year {(payload.semester + 1)//2} Sem {payload.semester} Section {section}. Import students first.",
        )

    for sp in students:
        sp.mentor_faculty_id = fp.id

    db.add(
        AuditLog(
            user_id=current_user.id,
            role="hod",
            action=f"Assigned Section Mentor {fp.user.full_name if fp.user else fp.id} to Sem {payload.semester} Sec {section}",
            entity_type="department",
            entity_id=dept.id,
        )
    )
    db.commit()
    return {
        "updated_students": len(students),
        "semester": payload.semester,
        "section": section,
        "mentor_name": fp.user.full_name if fp.user else "",
    }


def _ingest_hod_semester_content(
    *,
    db: Session,
    current_user: User,
    dept: Department,
    semester: int,
    academic_year: str,
    version_label: str,
    notes: str,
    auto_confirm: bool,
    content_bytes: bytes,
    file_name: str,
) -> Dict[str, Any]:
    """Save uploaded or pasted semester syllabus bytes, parse into subjects, and sync enrollments."""
    dest_path = save_syllabus_file(content_bytes, file_name)
    try:
        res = ingest_semester_syllabus_bundle(
            db=db,
            uploader=current_user,
            faculty_profile=None,
            dept=dept,
            semester=semester,
            academic_year=academic_year,
            file_name=file_name,
            file_path=dest_path,
            version_label=version_label,
            notes=notes,
            auto_confirm=auto_confirm,
            uploader_role_label="hod",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Syllabus extraction failed: {exc}")

    sem_students = (
        db.query(StudentProfile)
        .filter(StudentProfile.department_id == dept.id, StudentProfile.semester == semester)
        .all()
    )
    for sp in sem_students:
        _sync_student_enrollments(db, sp, dept.id)
    db.commit()
    return res


@router.post("/syllabus/semester-upload")
async def hod_upload_semester_syllabus(
    semester: int = Form(...),
    academic_year: str = Form("2026-2027"),
    version_label: str = Form("v1.0"),
    notes: str = Form(""),
    auto_confirm: bool = Form(False),
    pasted_text: str = Form(""),
    file: Optional[UploadFile] = File(default=None),
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """Upload a full Semester syllabus file OR paste syllabus text shared across all Sections."""
    if semester < 1 or semester > 12:
        raise HTTPException(status_code=400, detail="Semester must be between 1 and 12.")
    dept = _get_hod_department(current_user, db)

    if file and file.filename:
        content = await file.read()
        file_name = file.filename or f"sem{semester}_syllabus.pdf"
    elif pasted_text and len(pasted_text.strip()) >= 20:
        content = pasted_text.strip().encode("utf-8")
        file_name = f"sem{semester}_pasted_syllabus.txt"
    else:
        raise HTTPException(
            status_code=400,
            detail="Please upload a syllabus file or paste at least 20 characters of syllabus subjects/topics.",
        )

    return _ingest_hod_semester_content(
        db=db,
        current_user=current_user,
        dept=dept,
        semester=semester,
        academic_year=academic_year,
        version_label=version_label,
        notes=notes,
        auto_confirm=auto_confirm,
        content_bytes=content,
        file_name=file_name,
    )


@router.post("/syllabus/semester-paste")
def hod_paste_semester_syllabus(
    payload: SemesterSyllabusPasteRequest,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """Parse pasted semester syllabus text into structured subjects, units, lessons, and topics."""
    if payload.semester < 1 or payload.semester > 12:
        raise HTTPException(status_code=400, detail="Semester must be between 1 and 12.")
    cleaned = (payload.syllabus_text or "").strip()
    if len(cleaned) < 20:
        raise HTTPException(
            status_code=400,
            detail="Please paste at least 20 characters of syllabus subjects and topics.",
        )
    dept = _get_hod_department(current_user, db)
    return _ingest_hod_semester_content(
        db=db,
        current_user=current_user,
        dept=dept,
        semester=payload.semester,
        academic_year=payload.academic_year,
        version_label=payload.version_label,
        notes=payload.notes,
        auto_confirm=payload.auto_confirm,
        content_bytes=cleaned.encode("utf-8"),
        file_name=f"sem{payload.semester}_pasted_syllabus.txt",
    )


@router.get("/syllabus")
def hod_list_department_syllabi(
    semester: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    q = db.query(SyllabusDocument).filter(
        (SyllabusDocument.department_id == dept.id) | (SyllabusDocument.department_id.is_(None))
    )
    if semester:
        q = q.filter(SyllabusDocument.semester == semester)
    docs = q.order_by(SyllabusDocument.semester.asc(), SyllabusDocument.created_at.desc()).all()
    return [serialize_syllabus_document(d) for d in docs]


@router.get("/syllabus/{document_id}")
def hod_get_syllabus_detail(
    document_id: int,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    doc = db.query(SyllabusDocument).filter(SyllabusDocument.id == document_id).first()
    if not doc or (doc.department_id and doc.department_id != dept.id):
        raise HTTPException(status_code=404, detail="Syllabus document not found in your department.")
    return serialize_syllabus_detail(doc)


@router.post("/syllabus/{document_id}/confirm")
def hod_confirm_syllabus(
    document_id: int,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    doc = db.query(SyllabusDocument).filter(SyllabusDocument.id == document_id).first()
    if not doc or not doc.parsed_syllabus or (doc.department_id and doc.department_id != dept.id):
        raise HTTPException(status_code=404, detail="Parsed syllabus not found in your department.")
    doc.parsed_syllabus.confirmed_by = current_user.id
    doc.parsed_syllabus.confirmed_at = datetime.now(timezone.utc)
    db.add(AuditLog(user_id=current_user.id, role="hod", action="Confirmed Department Syllabus", entity_type="parsed_syllabus", entity_id=doc.parsed_syllabus.id))
    db.commit()
    return {"status": "confirmed", "confirmed_at": doc.parsed_syllabus.confirmed_at.isoformat()}


@router.delete("/syllabus/{document_id}")
def hod_archive_syllabus(
    document_id: int,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    doc = db.query(SyllabusDocument).filter(SyllabusDocument.id == document_id).first()
    if not doc or (doc.department_id and doc.department_id != dept.id):
        raise HTTPException(status_code=404, detail="Syllabus document not found in your department.")
    doc.is_active = False
    db.add(AuditLog(user_id=current_user.id, role="hod", action="Archived Department Syllabus", entity_type="syllabus_document", entity_id=doc.id))
    db.commit()
    return {"status": "archived"}


def _get_department_sections_by_semester(db: Session, dept: Department, hod_user_id: int) -> Dict[int, List[str]]:
    sections_map: Dict[int, set[str]] = {}
    for sp in db.query(StudentProfile).filter(StudentProfile.department_id == dept.id).all():
        sem = sp.semester or 1
        sec = (sp.section or "A").strip().upper() or "A"
        sections_map.setdefault(sem, set()).add(sec)

    dept_fac_ids = [
        fp.id
        for fp in db.query(FacultyProfile).filter(
            (FacultyProfile.department_id == dept.id) | (FacultyProfile.hod_user_id == hod_user_id)
        ).all()
    ]
    if dept_fac_ids:
        for a in db.query(FacultyCourseAssignment).filter(FacultyCourseAssignment.faculty_id.in_(dept_fac_ids)).all():
            sem = a.semester or 1
            sec = (a.section or "A").strip().upper() or "A"
            sections_map.setdefault(sem, set()).add(sec)

    return {sem: sorted(secs) for sem, secs in sorted(sections_map.items())}


def _upsert_department_course_assignment(
    *,
    db: Session,
    hod_user: User,
    dept: Department,
    payload: CourseAssignmentCreate,
) -> List[Dict[str, Any]]:
    """Allocate a department faculty member to one or all cohort sections of a syllabus subject."""
    fp = db.query(FacultyProfile).filter(FacultyProfile.id == payload.faculty_profile_id).first()
    if not fp or (fp.department_id != dept.id and fp.hod_user_id != hod_user.id):
        raise HTTPException(status_code=404, detail="Faculty member not found in your department.")
    course = db.query(Course).filter(Course.id == payload.course_id).first()
    if not course or (course.department_id not in (dept.id, None)):
        raise HTTPException(status_code=404, detail="Course not found in your department.")

    raw_section = (payload.section or "A").strip().upper() or "A"
    if raw_section == "ALL":
        sec_map = _get_department_sections_by_semester(db, dept, hod_user.id)
        target_sections = sec_map.get(payload.semester) or ["A"]
    else:
        target_sections = [raw_section]

    dept_fac_ids = [
        f.id
        for f in db.query(FacultyProfile).filter(
            (FacultyProfile.department_id == dept.id) | (FacultyProfile.hod_user_id == hod_user.id)
        ).all()
    ]

    created_or_updated: List[Dict[str, Any]] = []
    for sec in target_sections:
        slot_rows = (
            db.query(FacultyCourseAssignment)
            .filter(
                FacultyCourseAssignment.faculty_id.in_(dept_fac_ids) if dept_fac_ids else False,
                FacultyCourseAssignment.course_id == course.id,
                FacultyCourseAssignment.section == sec,
                FacultyCourseAssignment.semester == payload.semester,
            )
            .all()
        )
        same_fac = next((r for r in slot_rows if r.faculty_id == fp.id), None)
        if payload.replace_existing:
            if same_fac:
                for extra in slot_rows:
                    if extra.id != same_fac.id:
                        db.delete(extra)
                same_fac.academic_year = payload.academic_year
                row = same_fac
            elif slot_rows:
                row = slot_rows[0]
                row.faculty_id = fp.id
                row.academic_year = payload.academic_year
                for extra in slot_rows[1:]:
                    db.delete(extra)
            else:
                row = FacultyCourseAssignment(
                    faculty_id=fp.id,
                    course_id=course.id,
                    section=sec,
                    semester=payload.semester,
                    academic_year=payload.academic_year,
                )
                db.add(row)
                db.flush()
        else:
            if same_fac:
                row = same_fac
            else:
                row = FacultyCourseAssignment(
                    faculty_id=fp.id,
                    course_id=course.id,
                    section=sec,
                    semester=payload.semester,
                    academic_year=payload.academic_year,
                )
                db.add(row)
                db.flush()

        matching_students = (
            db.query(StudentProfile)
            .filter(
                StudentProfile.department_id == dept.id,
                StudentProfile.semester == payload.semester,
                StudentProfile.section == sec,
            )
            .all()
        )
        for sp in matching_students:
            _sync_student_enrollments(db, sp, dept.id)

        created_or_updated.append(
            {
                "id": row.id,
                "faculty_id": fp.id,
                "faculty_name": fp.user.full_name if fp.user else f"Faculty #{fp.id}",
                "course_id": course.id,
                "course_title": course.title,
                "section": sec,
                "semester": payload.semester,
            }
        )
    return created_or_updated


@router.get("/subject-allocations")
def list_subject_faculty_allocations(
    semester: Optional[int] = Query(default=None),
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """List extracted/department syllabus subjects alongside their section-wise faculty allocations."""
    dept = _get_hod_department(current_user, db)
    sections_by_sem = _get_department_sections_by_semester(db, dept, current_user.id)

    dept_faculty = db.query(FacultyProfile).filter(
        (FacultyProfile.department_id == dept.id) | (FacultyProfile.hod_user_id == current_user.id)
    ).all()
    fac_map = {fp.id: fp for fp in dept_faculty}
    fac_ids = list(fac_map.keys())

    assignments = (
        db.query(FacultyCourseAssignment)
        .filter(FacultyCourseAssignment.faculty_id.in_(fac_ids))
        .order_by(FacultyCourseAssignment.semester.asc(), FacultyCourseAssignment.section.asc())
        .all()
        if fac_ids
        else []
    )
    allocs_by_course: Dict[int, List[Dict[str, Any]]] = {}
    for a in assignments:
        fp = fac_map.get(a.faculty_id)
        allocs_by_course.setdefault(a.course_id, []).append(
            {
                "assignment_id": a.id,
                "faculty_profile_id": a.faculty_id,
                "faculty_name": fp.user.full_name if fp and fp.user else f"Faculty #{a.faculty_id}",
                "faculty_college_id": fp.user.college_id if fp and fp.user else "",
                "section": (a.section or "A").upper(),
                "semester": a.semester,
                "academic_year": a.academic_year,
            }
        )

    # Prefer active SyllabusDocument entries first so pasted/uploaded syllabus metadata is rich
    docs_q = (
        db.query(SyllabusDocument)
        .filter(SyllabusDocument.department_id == dept.id, SyllabusDocument.is_active.is_(True))
        .order_by(SyllabusDocument.semester.asc(), SyllabusDocument.created_at.desc())
    )
    docs = docs_q.all()

    subjects_by_course: Dict[int, Dict[str, Any]] = {}
    for d in docs:
        if d.course_id in subjects_by_course:
            continue
        ser = serialize_syllabus_document(d)
        c = d.course
        course_sem = (c.semester if c and c.semester else d.semester) or 1
        if semester and course_sem != semester:
            continue
        ps = d.parsed_syllabus
        subjects_by_course[d.course_id] = {
            "course_id": d.course_id,
            "document_id": d.id,
            "course_code": ps.course_code if ps else "",
            "course_title": c.title if c else ser["course_title"],
            "domain": c.domain if c else "Core Computing",
            "semester": course_sem,
            "credits": ps.credits if ps else 4,
            "units_count": ser["units_count"],
            "lessons_count": ser["lessons_count"],
            "topics_count": ser["topics_count"],
            "is_confirmed": ser["is_confirmed"],
            "source_file": d.file_name,
            "is_pasted": "pasted_syllabus" in (d.file_name or "").lower(),
            "allocations": [
                al for al in allocs_by_course.get(d.course_id, []) if al["semester"] == course_sem
            ],
        }

    # Include any department syllabus Course rows without an active SyllabusDocument
    extra_courses = (
        db.query(Course)
        .filter(
            Course.department_id == dept.id,
            Course.source_type == "syllabus",
            Course.status == "Active",
        )
        .order_by(Course.semester.asc().nullslast(), Course.id.asc())
        .all()
    )
    for c in extra_courses:
        if c.id in subjects_by_course:
            continue
        c_sem = c.semester or 1
        if semester and c_sem != semester:
            continue
        subjects_by_course[c.id] = {
            "course_id": c.id,
            "document_id": None,
            "course_code": "",
            "course_title": c.title,
            "domain": c.domain,
            "semester": c_sem,
            "credits": 4,
            "units_count": 0,
            "lessons_count": 0,
            "topics_count": 0,
            "is_confirmed": True,
            "source_file": c.provider or "Department Catalog",
            "is_pasted": False,
            "allocations": [al for al in allocs_by_course.get(c.id, []) if al["semester"] == c_sem],
        }

    subjects_list = sorted(
        subjects_by_course.values(),
        key=lambda item: (item["semester"], item["course_title"].lower()),
    )
    return {
        "sections_by_semester": {str(k): v for k, v in sections_by_sem.items()},
        "subjects": subjects_list,
    }


@router.post("/course-assignments")
def assign_subject_incharge(
    payload: CourseAssignmentCreate,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    rows = _upsert_department_course_assignment(db=db, hod_user=current_user, dept=dept, payload=payload)
    db.add(
        AuditLog(
            user_id=current_user.id,
            role="hod",
            action=f"Allocated {rows[0]['faculty_name']} to {rows[0]['course_title']} (Sem {payload.semester} Sec {payload.section})",
            entity_type="course",
            entity_id=payload.course_id,
        )
    )
    db.commit()
    return rows[0]


@router.post("/course-assignments/bulk")
def bulk_assign_subjects_incharge(
    payload: BulkCourseAssignmentRequest,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """Allocate faculty members across multiple syllabus subjects and sections in one request."""
    if not payload.items:
        raise HTTPException(status_code=400, detail="Select at least one subject and faculty member to allocate.")
    dept = _get_hod_department(current_user, db)
    all_rows: List[Dict[str, Any]] = []
    for item in payload.items:
        all_rows.extend(_upsert_department_course_assignment(db=db, hod_user=current_user, dept=dept, payload=item))
    db.add(
        AuditLog(
            user_id=current_user.id,
            role="hod",
            action=f"Bulk Allocated {len(all_rows)} Subject-Section In-Charge(s)",
            entity_type="department",
            entity_id=dept.id,
        )
    )
    db.commit()
    return {"allocated_count": len(all_rows), "allocations": all_rows}


@router.delete("/course-assignments/{assignment_id}")
def unassign_subject_incharge(
    assignment_id: int,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """Remove a department subject-faculty allocation."""
    dept = _get_hod_department(current_user, db)
    row = db.query(FacultyCourseAssignment).filter(FacultyCourseAssignment.id == assignment_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Allocation not found.")
    fp = db.query(FacultyProfile).filter(FacultyProfile.id == row.faculty_id).first()
    if not fp or (fp.department_id != dept.id and fp.hod_user_id != current_user.id):
        raise HTTPException(status_code=403, detail="Access denied: allocation belongs to another department.")
    db.delete(row)
    db.add(
        AuditLog(
            user_id=current_user.id,
            role="hod",
            action=f"Removed Subject In-Charge Allocation #{assignment_id}",
            entity_type="faculty_course_assignment",
            entity_id=assignment_id,
        )
    )
    db.commit()
    return {"deleted": True, "id": assignment_id}


class HodTrainingDecision(BaseModel):
    decision: str  # Approved, Rejected, Revision Requested, Scheduled
    comment: str = ""


@router.get("/student-interests")
def get_hod_student_interests(
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """Department-level student interest & demand analytics report for HOD."""
    dept = _get_hod_department(current_user, db)
    dept_student_ids = [
        sp.id
        for sp in db.query(StudentProfile).filter(StudentProfile.department_id == dept.id).all()
    ]
    logs_query = db.query(StudentInterestLog)
    if dept_student_ids:
        logs_query = logs_query.filter(StudentInterestLog.student_id.in_(dept_student_ids))
    logs = logs_query.order_by(StudentInterestLog.created_at.desc()).limit(100).all()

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

    return StudentInterestReportAgent().run(
        {
            "department": dept.name,
            "interest_logs": interest_payload,
            "syllabus_topics": syllabus_topics,
            "avg_exam_scores_by_domain": avg_by_domain,
        }
    )


@router.get("/training-approvals")
def list_hod_training_requests(
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """List faculty training and student session requests for this department."""
    dept = _get_hod_department(current_user, db)
    dept_faculty_ids = [
        fp.id
        for fp in db.query(FacultyProfile).filter(
            (FacultyProfile.department_id == dept.id) | (FacultyProfile.hod_user_id == current_user.id)
        ).all()
    ]
    reqs = (
        db.query(FacultyTrainingRequest)
        .filter(
            (FacultyTrainingRequest.department_id == dept.id)
            | (FacultyTrainingRequest.faculty_id.in_(dept_faculty_ids) if dept_faculty_ids else False)
        )
        .order_by(FacultyTrainingRequest.created_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "faculty_name": r.faculty.user.full_name if r.faculty and r.faculty.user else "Faculty",
            "request_type": r.request_type,
            "title": r.title,
            "domain": r.domain,
            "target_audience": r.target_audience,
            "student_demand_count": r.student_demand_count,
            "required_resources": r.required_resources,
            "preferred_dates": r.preferred_dates,
            "justification": r.justification,
            "status": r.status,
            "review_comment": r.review_comment,
            "created_at": r.created_at.isoformat(),
        }
        for r in reqs
    ]


@router.post("/training-approvals/{request_id}/decision")
def decide_hod_training_request(
    request_id: int,
    payload: HodTrainingDecision,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """HOD approves, schedules, or requests revision on a department faculty training/session request."""
    r = db.query(FacultyTrainingRequest).filter(FacultyTrainingRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Training/Session request not found")
    if payload.decision not in {"Approved", "Rejected", "Revision Requested", "Scheduled"}:
        raise HTTPException(status_code=400, detail="Invalid decision")

    brief = TrainingApprovalAgent().run(
        {
            "training_request": {
                "title": r.title,
                "request_type": r.request_type,
                "domain": r.domain,
                "target_audience": r.target_audience,
                "justification": r.justification,
            },
            "student_demand_count": r.student_demand_count,
        }
    )

    r.status = payload.decision
    r.reviewed_by = current_user.id
    r.review_comment = payload.comment or "; ".join(brief.get("decision_points", [])[:2])
    r.decided_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            user_id=current_user.id,
            role="hod",
            action=f"HOD {payload.decision} Training Request",
            entity_type="faculty_training_request",
            entity_id=r.id,
        )
    )
    db.commit()
    return {"status": r.status, "request_id": r.id, "ai_summary": brief}


class CredentialPdfPayload(BaseModel):
    title: str = "New User Login Credentials"
    credentials: List[Dict[str, Any]]


class CredentialResetExportRequest(BaseModel):
    target_role: str = "students"  # faculty, students, all
    scope: str = "pending_only"  # pending_only, selected, all_filtered
    user_ids: List[int] = []
    year: Optional[int] = None
    section: Optional[str] = None
    format: str = "csv"  # csv, pdf


@router.post("/credentials/pdf")
def export_credentials_pdf_from_batch(
    payload: CredentialPdfPayload,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """Render a printable PDF credential slip from a just-synced batch of new credentials."""
    dept = _get_hod_department(current_user, db)
    pdf_bytes = generate_credentials_pdf(
        title=payload.title,
        institution=current_user.institution or dept.institution,
        department=dept.name,
        issued_by=current_user.full_name,
        generated_at=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        credentials=payload.credentials,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{dept.code}_New_Credentials.pdf"'},
    )


@router.post("/credentials/export")
def generate_and_export_credentials(
    payload: CredentialResetExportRequest,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    """Reset temporary passwords for pending/selected Faculty & Students and export CSV or PDF."""
    dept = _get_hod_department(current_user, db)
    target_users: List[Dict[str, Any]] = []

    if payload.target_role in ("faculty", "all"):
        fps = (
            db.query(FacultyProfile)
            .filter((FacultyProfile.department_id == dept.id) | (FacultyProfile.hod_user_id == current_user.id))
            .all()
        )
        for fp in fps:
            u = fp.user
            if not u:
                continue
            if payload.scope == "selected" and u.id not in payload.user_ids:
                continue
            if payload.scope == "pending_only" and not u.must_change_password:
                continue
            target_users.append({"user": u, "role": "Faculty", "batch": fp.designation or "Faculty"})

    if payload.target_role in ("students", "all"):
        q = db.query(StudentProfile).filter(StudentProfile.department_id == dept.id)
        if payload.section and payload.section.upper() != "ALL":
            q = q.filter(StudentProfile.section == payload.section.strip().upper())
        for sp in q.all():
            u = sp.user
            if not u:
                continue
            stu_year = (sp.semester + 1) // 2
            if payload.year and stu_year != payload.year:
                continue
            if payload.scope == "selected" and u.id not in payload.user_ids:
                continue
            if payload.scope == "pending_only" and not u.must_change_password:
                continue
            target_users.append(
                {
                    "user": u,
                    "role": "Student",
                    "batch": f"Year {stu_year} • Sem {sp.semester} • Sec {sp.section or 'A'}",
                }
            )

    if not target_users:
        raise HTTPException(
            status_code=404,
            detail="No matching pending or selected users found to issue credentials for.",
        )

    issued: List[Dict[str, Any]] = []
    for entry in target_users:
        u: User = entry["user"]
        temp_pw = _gen_temp_password(10)
        u.password_hash = get_password_hash(temp_pw)
        u.must_change_password = True
        issued.append(
            {
                "role": entry["role"],
                "full_name": u.full_name,
                "email": u.email,
                "college_id": u.college_id,
                "department": dept.name,
                "batch": entry["batch"],
                "temp_password": temp_pw,
            }
        )

    db.add(
        AuditLog(
            user_id=current_user.id,
            role="hod",
            action=f"Issued & Exported {len(issued)} Credential(s) ({payload.target_role})",
            entity_type="department",
            entity_id=dept.id,
        )
    )
    db.commit()

    if payload.format.lower() == "pdf":
        pdf_bytes = generate_credentials_pdf(
            title=f"{payload.target_role.title()} Onboarding Credentials",
            institution=current_user.institution or dept.institution,
            department=dept.name,
            issued_by=current_user.full_name,
            generated_at=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            credentials=issued,
        )
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{dept.code}_{payload.target_role}_credentials.pdf"'},
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["role", "full_name", "email", "college_id", "department", "batch_or_designation", "temp_password"])
    for item in issued:
        writer.writerow([
            item["role"],
            item["full_name"],
            item["email"],
            item["college_id"],
            item["department"],
            item["batch"],
            item["temp_password"],
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{dept.code}_{payload.target_role}_credentials.csv"'},
    )


@router.post("/courses/{course_id}/prewarm")
def hod_prewarm_course_study_kit(
    course_id: int,
    current_user: User = Depends(require_role(["hod"])),
    db: Session = Depends(get_db),
):
    dept = _get_hod_department(current_user, db)
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course or (course.department_id not in (dept.id, None)):
        raise HTTPException(status_code=404, detail="Course not found in your department.")
    try:
        res = prewarm_cohort_study_kit(db, current_user, dept_id=dept.id, course_id=course_id)
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    db.add(
        AuditLog(
            user_id=current_user.id,
            role="hod",
            action=f"HOD Pre-Warmed Study Kit ({res['course_title']})",
            entity_type="course",
            entity_id=course_id,
        )
    )
    db.commit()
    return res
