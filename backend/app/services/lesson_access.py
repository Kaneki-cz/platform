"""Whether a student can open a lecture yet: an earlier standalone exam not
passed (see exam_gate.py), or an access code generated for it that this
student hasn't redeemed (see app/models/lesson_access_code.py).

Shared by GET /lessons/{id} and GET /lessons/{id}/questions so the two can't
drift apart. Staff (instructor/admin) are never locked out.
"""
from dataclasses import dataclass

from sqlalchemy.orm import Session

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


def lock_state(db: Session, user: User, lesson: Lesson) -> LockState:
    if user.role != UserRole.student:
        return LockState()

    locked_by_exam = exam_gate.is_locked_by_exam(
        db, user.id, lesson.course_id, lesson.order_index, lesson.exempt_from_exam_gate
    )
    requires_code = (
        db.query(LessonAccessCode.id).filter(LessonAccessCode.lesson_id == lesson.id).first() is not None
    )
    code_unlocked = True
    if requires_code:
        code_unlocked = (
            db.query(LessonAccessCode.id)
            .filter(
                LessonAccessCode.lesson_id == lesson.id,
                LessonAccessCode.redeemed_by_user_id == user.id,
            )
            .first()
            is not None
        )
    return LockState(locked_by_exam=locked_by_exam, requires_code=requires_code, code_unlocked=code_unlocked)
