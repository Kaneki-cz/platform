"""Which standalone exams a student has passed. The exam-gate rule itself
(which lectures that locks) lives in app/services/lesson_access.py, the one
place every lecture endpoint asks — see app/models/exam.py for the data
model.
"""
import uuid

from sqlalchemy.orm import Session

from app.models.exam import ExamAttempt


def passed_exam_ids(db: Session, user_id: uuid.UUID, exam_ids: list[uuid.UUID]) -> set[uuid.UUID]:
    """The subset of `exam_ids` this user has PASSED on at least one
    attempt (best-attempt semantics — a single passing attempt counts
    forever, same as quiz_passed elsewhere on this platform)."""
    if not exam_ids:
        return set()
    rows = (
        db.query(ExamAttempt.exam_id)
        .filter(
            ExamAttempt.user_id == user_id,
            ExamAttempt.exam_id.in_(exam_ids),
            ExamAttempt.passed.is_(True),
        )
        .distinct()
        .all()
    )
    return {row[0] for row in rows}
