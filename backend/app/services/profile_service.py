from typing import List
from sqlalchemy.orm import Session

from app.models.models import StudentProfile, User
from app.schemas.schemas import StudentProfileOut, StudentSkillItem


def calculate_profile_completeness(profile: StudentProfile, skills_count: int) -> int:
    """Compute a deterministic 0-100 profile completeness score."""
    checks = [
        bool(profile.phone and profile.phone.strip()),
        bool(profile.college and profile.college.strip()),
        bool(profile.degree and profile.degree.strip()),
        bool(profile.branch and profile.branch.strip()),
        bool(profile.semester and profile.semester > 0),
        bool(profile.graduation_year and profile.graduation_year > 0),
        bool(profile.target_role and profile.target_role.strip()),
        bool(profile.bio and len(profile.bio.strip()) >= 20),
        skills_count >= 3,
        skills_count >= 6,
    ]
    return round((sum(1 for c in checks if c) / len(checks)) * 100)


def serialize_student_profile(user: User, profile: StudentProfile, db: Session) -> StudentProfileOut:
    """Build a complete StudentProfileOut DTO from User and StudentProfile."""
    skills: List[StudentSkillItem] = [
        StudentSkillItem(
            skill_name=ss.skill.name,
            category=ss.skill.category,
            proficiency=ss.proficiency,
            source=ss.source,
        )
        for ss in profile.skills
        if ss.skill is not None
    ]
    completeness = calculate_profile_completeness(profile, len(skills))
    if profile.profile_completeness != completeness:
        profile.profile_completeness = completeness
        db.commit()

    return StudentProfileOut(
        id=profile.id,
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        college_id=user.college_id,
        department=user.department,
        phone=profile.phone or "",
        college=profile.college or "",
        degree=profile.degree or "",
        branch=profile.branch or "",
        semester=profile.semester or 1,
        graduation_year=profile.graduation_year or 2027,
        target_role=profile.target_role or "",
        bio=profile.bio or "",
        profile_completeness=completeness,
        skills=skills,
    )
