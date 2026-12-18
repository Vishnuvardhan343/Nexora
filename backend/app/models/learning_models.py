from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base
from app.models.models import utcnow


class LearningResource(Base):
    __tablename__ = "learning_resources"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(220), nullable=False)
    resource_type = Column(String(50), nullable=False, default="Documentation")  # Video, Interactive Lab, Documentation, Practice Repo, Cheatsheet
    learning_style = Column(String(50), nullable=False, default="Hands-on")  # Visual, Hands-on, Reading, Problem-Solving
    domain = Column(String(100), nullable=False, index=True)
    skill_tag = Column(String(100), nullable=False, default="")
    level = Column(String(40), nullable=False, default="Beginner")
    url = Column(String(500), nullable=False)
    description = Column(Text, default="")
    is_verified = Column(Boolean, default=True, nullable=False)
    source_scope = Column(String(40), nullable=False, default="curated", index=True)  # curated, faculty, student_personal, student_shared
    owner_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="SET NULL"), nullable=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    unit_title = Column(String(200), default="")
    upvotes = Column(Integer, default=0, nullable=False)
    status = Column(String(30), default="Active", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class StudentResourceInteraction(Base):
    __tablename__ = "student_resource_interactions"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    resource_id = Column(Integer, ForeignKey("learning_resources.id", ondelete="CASCADE"), nullable=False, index=True)
    is_bookmarked = Column(Boolean, default=False, nullable=False)
    is_helpful = Column(Boolean, default=False, nullable=False)
    is_completed = Column(Boolean, default=False, nullable=False)
    personal_note = Column(Text, default="")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class StudentLearningPath(Base):
    __tablename__ = "student_learning_paths"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    path_title = Column(String(220), nullable=False)
    interested_domain = Column(String(100), nullable=False)
    target_role = Column(String(120), default="")
    custom_wish = Column(Text, default="")
    weekly_hours = Column(Integer, default=10)
    preferences_json = Column(Text, default="{}")
    summary = Column(Text, default="")
    syllabus_gap_analysis = Column(Text, default="")
    ahead_of_syllabus_topics_json = Column(Text, default="[]")
    study_schedule_tips_json = Column(Text, default="[]")
    career_readiness_outcome = Column(Text, default="")
    student_year = Column(Integer, default=1)
    student_semester = Column(Integer, default=1)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    milestones = relationship(
        "LearningPathMilestone",
        back_populates="path",
        cascade="all, delete-orphan",
        order_by="LearningPathMilestone.phase_number",
    )


class LearningPathMilestone(Base):
    __tablename__ = "learning_path_milestones"

    id = Column(Integer, primary_key=True, index=True)
    path_id = Column(Integer, ForeignKey("student_learning_paths.id", ondelete="CASCADE"), nullable=False, index=True)
    phase_number = Column(Integer, nullable=False)
    week_range = Column(String(60), default="")
    title = Column(String(200), nullable=False)
    syllabus_bridge = Column(Text, default="")
    industry_gap_filled = Column(Text, default="")
    topics_json = Column(Text, default="[]")
    recommended_courses_json = Column(Text, default="[]")
    recommended_certs_json = Column(Text, default="[]")
    external_resources_json = Column(Text, default="[]")
    mini_project = Column(Text, default="")
    practice_exam_topic = Column(String(200), default="")
    is_completed = Column(Boolean, default=False, nullable=False)
    quiz_passed = Column(Boolean, default=False, nullable=False)
    quiz_score = Column(Float, nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    path = relationship("StudentLearningPath", back_populates="milestones")


class StudentDoubtThread(Base):
    __tablename__ = "student_doubt_threads"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="SET NULL"), nullable=True)
    lesson_title = Column(String(200), default="")
    milestone_id = Column(Integer, ForeignKey("learning_path_milestones.id", ondelete="SET NULL"), nullable=True)
    exam_question_id = Column(Integer, nullable=True)
    title = Column(String(240), nullable=False)
    domain = Column(String(100), default="General")
    explanation_style = Column(String(60), default="Simple Intuition")
    is_resolved = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    messages = relationship(
        "StudentDoubtMessage",
        back_populates="thread",
        cascade="all, delete-orphan",
        order_by="StudentDoubtMessage.created_at",
    )


class StudentDoubtMessage(Base):
    __tablename__ = "student_doubt_messages"

    id = Column(Integer, primary_key=True, index=True)
    thread_id = Column(Integer, ForeignKey("student_doubt_threads.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(20), nullable=False)  # student, assistant
    content = Column(Text, nullable=False)
    explanation_style = Column(String(60), default="")
    quick_check_json = Column(Text, default="{}")
    cache_hit = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    thread = relationship("StudentDoubtThread", back_populates="messages")


class DoubtFaqCache(Base):
    __tablename__ = "doubt_faq_cache"

    id = Column(Integer, primary_key=True, index=True)
    cache_key = Column(String(120), unique=True, nullable=False, index=True)
    course_id = Column(Integer, nullable=True)
    lesson_title = Column(String(200), default="")
    explanation_style = Column(String(60), default="Simple Intuition")
    question_text = Column(Text, nullable=False)
    answer_markdown = Column(Text, nullable=False)
    quick_check_json = Column(Text, default="{}")
    hit_count = Column(Integer, default=1, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ExamBlueprint(Base):
    __tablename__ = "exam_blueprints"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    domain = Column(String(100), nullable=False, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="SET NULL"), nullable=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    duration_minutes = Column(Integer, default=20, nullable=False)
    description = Column(Text, default="")
    pattern_spec_json = Column(Text, default="[]")  # sections: [{section_name, question_count, difficulty, question_format, marks_per_question, topic_hint}]
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ExamQuestionBank(Base):
    __tablename__ = "exam_question_bank"

    id = Column(Integer, primary_key=True, index=True)
    blueprint_id = Column(Integer, ForeignKey("exam_blueprints.id", ondelete="CASCADE"), nullable=True, index=True)
    domain = Column(String(100), nullable=False, index=True)
    course_id = Column(Integer, nullable=True)
    section_name = Column(String(100), default="Core Section")
    skill_tag = Column(String(100), nullable=False, index=True)
    difficulty = Column(String(40), default="Intermediate")
    question_format = Column(String(40), default="mcq")  # mcq, code_trace, ordering, matching
    marks = Column(Integer, default=1)
    question_text = Column(Text, nullable=False)
    payload_json = Column(Text, default="{}")  # options, code_snippet, scrambled_items, match_left/match_right
    correct_answer = Column(Text, nullable=False)
    hints_json = Column(Text, default="[]")
    explanation = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class UnitFlashcardDeck(Base):
    __tablename__ = "unit_flashcard_decks"

    id = Column(Integer, primary_key=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="SET NULL"), nullable=True, index=True)
    domain = Column(String(100), default="General")
    unit_title = Column(String(220), nullable=False, index=True)
    cards_json = Column(Text, default="[]")  # [{front, back, hint, key_formula_or_code, tag}]
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class StudentFlashcardProgress(Base):
    __tablename__ = "student_flashcard_progress"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    deck_id = Column(Integer, ForeignKey("unit_flashcard_decks.id", ondelete="CASCADE"), nullable=False, index=True)
    card_index = Column(Integer, nullable=False)
    confidence = Column(String(20), default="medium")  # easy, medium, hard
    review_count = Column(Integer, default=1, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class KnowledgeChunk(Base):
    __tablename__ = "knowledge_chunks"

    id = Column(Integer, primary_key=True, index=True)
    source_type = Column(String(40), nullable=False, index=True)  # syllabus, curated_doc, industry
    source_title = Column(String(220), nullable=False)
    source_url = Column(String(500), default="")
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="SET NULL"), nullable=True, index=True)
    domain = Column(String(100), default="General", index=True)
    unit_title = Column(String(200), default="")
    skill_tag = Column(String(100), default="")
    content_hash = Column(String(64), nullable=False, index=True)
    chunk_text = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AiCourseModule(Base):
    __tablename__ = "ai_course_modules"

    id = Column(Integer, primary_key=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    module_order = Column(Integer, nullable=False, default=1)
    title = Column(String(220), nullable=False)
    syllabus_gap_addressed = Column(Text, default="")
    learning_objectives_json = Column(Text, default="[]")
    estimated_minutes = Column(Integer, default=45, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    lessons = relationship(
        "AiCourseLesson",
        back_populates="module",
        cascade="all, delete-orphan",
        order_by="AiCourseLesson.lesson_order",
    )


class AiCourseLesson(Base):
    __tablename__ = "ai_course_lessons"

    id = Column(Integer, primary_key=True, index=True)
    module_id = Column(Integer, ForeignKey("ai_course_modules.id", ondelete="CASCADE"), nullable=False, index=True)
    lesson_order = Column(Integer, nullable=False, default=1)
    title = Column(String(220), nullable=False)
    is_generated = Column(Boolean, default=False, nullable=False)
    study_markdown = Column(Text, default="")
    code_example = Column(Text, default="")
    exam_sheet_markdown = Column(Text, default="")
    key_takeaways_json = Column(Text, default="[]")
    mini_exercise = Column(Text, default="")
    practice_check_json = Column(Text, default="{}")
    citations_json = Column(Text, default="[]")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    module = relationship("AiCourseModule", back_populates="lessons")


class StudentCourseLessonProgress(Base):
    __tablename__ = "student_course_lesson_progress"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    lesson_id = Column(Integer, ForeignKey("ai_course_lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    is_completed = Column(Boolean, default=False, nullable=False)
    check_passed = Column(Boolean, default=False, nullable=False)
    preferred_view = Column(String(20), default="study", nullable=False)  # study | exam
    completed_at = Column(DateTime(timezone=True), nullable=True)
