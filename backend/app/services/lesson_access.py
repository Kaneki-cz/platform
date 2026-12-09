"""Whether a student can open a lecture yet. The one place that decides it;
every endpoint that hands out lecture content asks here:

- GET /lessons/{id} and GET /lessons/{id}/questions (one lecture),
- GET /uploads/video-url (the signed playback link),
- GET /courses/{id} (every lecture of a chapter at once, for the list).

A lecture is locked for a student when either:

- an earlier standalone exam in the same chapter isn't passed yet (unless
  the lecture is exempt_from_exam_gate), see app/models/exam.py, or
- access codes were generated for it and this student hasn't redeemed one,
  see app/models/lesson_access_code.py.

Staff (instructor/admin) are never locked out.
"""
import uuid
from collections.abc import Iterable
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.models.exam import Exam
from app.models.lesson import Lesson
from app.models.lesson_access_code import LessonAccessCode
from app.models.user import User, UserRole
from app.services import exam_gate


@dataclass(frozen=True)
class LockState:
    locked_by_exam: bool = False
    requires_code: bool = False
    code_unlocked: bool = True

    @property
    def locked(self) -> bool:
        return self.locked_by_exam or (self.requires_code and not self.code_unlocked)


OPEN = LockState()


def is_exam_locked(lesson: Lesson, chapter_exams: Iterable[Exam], passed_exam_ids: set[uuid.UUID]) -> bool:
    """The exam-gate rule: every exam placed before the lecture in its
    chapter must be passed."""
    if lesson.exempt_from_exam_gate:
        return False
    return any(e.order_index < lesson.order_index and e.id not in passed_exam_ids for e in chapter_exams)


def lock_states(db: Session, user: User, lessons: list[Lesson]) -> dict[uuid.UUID, LockState]:
    """Lock state of each lecture for `user`, with a fixed number of queries
    however many lectures (the chapter list asks for all of them)."""
    if user.role != UserRole.student or not lessons:
        return {lesson.id: OPEN for lesson in lessons}

    course_ids = {lesson.course_id for lesson in lessons if lesson.course_id}
    exams = db.query(Exam).filter(Exam.course_id.in_(course_ids)).all() if course_ids else []
    passed = exam_gate.passed_exam_ids(db, user.id, [e.id for e in exams])
    exams_by_course: dict[uuid.UUID, list[Exam]] = {}
    for exam in exams:
        exams_by_course.setdefault(exam.course_id, []).append(exam)

    codes = (
        db.query(LessonAccessCode.lesson_id, LessonAccessCode.redeemed_by_user_id)
        .filter(LessonAccessCode.lesson_id.in_([lesson.id for lesson in lessons]))
        .all()
    )
    gated = {lesson_id for lesson_id, _ in codes}
    unlocked = {lesson_id for lesson_id, redeemed_by in codes if redeemed_by == user.id}

    return {
        lesson.id: LockState(
            locked_by_exam=is_exam_locked(lesson, exams_by_course.get(lesson.course_id, []), passed),
            requires_code=lesson.id in gated,
            code_unlocked=lesson.id not in gated or lesson.id in unlocked,
        )
        for lesson in lessons
    }


def lock_state(db: Session, user: User, lesson: Lesson) -> LockState:
    """Lock state of one lecture for `user`."""
    return lock_states(db, user, [lesson])[lesson.id]
