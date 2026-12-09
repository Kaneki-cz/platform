import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import ensure_can_manage_course, get_current_user, require_instructor_or_admin
from app.db.database import get_db
from app.models.course import Course
from app.models.lesson import Lesson
from app.models.progress import LessonProgress
from app.models.user import User, UserRole
from app.schemas.course import LessonCreate, LessonDetailOut, LessonUpdate
from app.services import b2_storage, lesson_access

router = APIRouter(prefix="/api/v1/lessons", tags=["lessons"])


@router.get("/{lesson_id}", response_model=LessonDetailOut)
def get_lesson(
    lesson_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LessonDetailOut:
    lesson = db.get(Lesson, lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")

    video_url = lesson.video_url
    views_used: int | None = None
    views_allowed: int | None = None
    view_limit_reached = False
    # Exam gate and code gate (see app/services/lesson_access.py). Checked
    # before the view-count logic below so a locked lecture never silently
    # burns a view. A locked lecture hands back neither its video nor its
    # text: the app shows why it's locked instead.
    state = lesson_access.lock_state(db, current_user, lesson)
    requires_code = state.requires_code
    code_unlocked = state.code_unlocked
    locked_by_exam = state.locked_by_exam
    content = lesson.content
    if state.locked:
        video_url = None
        content = None

    # The view-count cap only ever applies to students, and only to lessons
    # an instructor/admin explicitly opted into limiting (max_views is NULL
    # by default = unlimited — see app/models/lesson.py). This same endpoint
    # is also what the admin "manage questions" screen calls to show a
    # lecture's title while editing, so instructor/admin callers must never
    # be capped or counted here.
    if (
        current_user.role == UserRole.student
        and lesson.max_views is not None
        and lesson.video_url
        and (not requires_code or code_unlocked)
        and not locked_by_exam
    ):
        entry = (
            db.query(LessonProgress)
            .filter(LessonProgress.user_id == current_user.id, LessonProgress.lesson_id == lesson.id)
            .first()
        )
        if entry is None:
            entry = LessonProgress(user_id=current_user.id, lesson_id=lesson.id)
            db.add(entry)
            db.flush()  # so entry.view_count/bonus_views (both default 0) are usable below

        views_allowed = lesson.max_views + entry.bonus_views
        view_limit_reached = entry.view_count >= views_allowed
        if view_limit_reached:
            # Already used up every allowed view (base + any admin-granted
            # bonus) — hand back no video_url at all so the app can't play
            # it, instead of merely hoping the UI hides the player.
            video_url = None
        else:
            entry.view_count += 1
            db.commit()
            db.refresh(entry)
        views_used = entry.view_count

    # Resolve the teacher who owns this lesson's course — needed by the mobile
    # lesson screen to call the enrollment check. Loaded lazily here so the
    # common instructor/admin path that doesn't need it pays no extra query.
    teacher_id: uuid.UUID | None = None
    if lesson.course_id:
        course = db.get(Course, lesson.course_id)
        if course:
            teacher_id = course.teacher_id

    return LessonDetailOut(
        id=lesson.id,
        title=lesson.title,
        content=content,
        video_url=video_url,
        cover_image_url=lesson.cover_image_url,
        order_index=lesson.order_index,
        max_views=lesson.max_views,
        views_used=views_used,
        views_allowed=views_allowed,
        view_limit_reached=view_limit_reached,
        requires_code=requires_code,
        code_unlocked=code_unlocked,
        locked_by_exam=locked_by_exam,
        exempt_from_exam_gate=lesson.exempt_from_exam_gate,
        teacher_id=teacher_id,
    )


def _ensure_course_exists(db: Session, course_id: uuid.UUID) -> None:
    if not db.get(Course, course_id):
        raise HTTPException(status_code=404, detail="Course not found")


@router.post("", response_model=LessonDetailOut, status_code=201)
def create_lesson(
    payload: LessonCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_instructor_or_admin),
) -> Lesson:
    _ensure_course_exists(db, payload.course_id)
    ensure_can_manage_course(db, current_user, payload.course_id)

    lesson = Lesson(
        course_id=payload.course_id,
        title=payload.title,
        content=payload.content,
        video_url=payload.video_url,
        cover_image_url=payload.cover_image_url,
        order_index=payload.order_index,
        max_views=payload.max_views,
        exempt_from_exam_gate=payload.exempt_from_exam_gate,
    )
    db.add(lesson)
    db.commit()
    db.refresh(lesson)
    return lesson


@router.put("/{lesson_id}", response_model=LessonDetailOut)
def update_lesson(
    lesson_id: uuid.UUID,
    payload: LessonUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_instructor_or_admin),
) -> Lesson:
    lesson = db.get(Lesson, lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    ensure_can_manage_course(db, current_user, lesson.course_id)

    fields = payload.model_dump(exclude_unset=True)
    # Captured before the field is overwritten below — these are the video
    # and/or cover image about to be replaced, if any. Only actually stale
    # (and worth deleting from R2) once the new value is different AND the
    # commit below succeeds; see the cleanup calls after db.commit().
    old_video_url = lesson.video_url if "video_url" in fields else None
    old_cover_image_url = lesson.cover_image_url if "cover_image_url" in fields else None

    for field, value in fields.items():
        setattr(lesson, field, value)
    db.commit()
    db.refresh(lesson)

    if old_video_url is not None and old_video_url != lesson.video_url:
        b2_storage.delete_object_for_url(old_video_url)
    if old_cover_image_url is not None and old_cover_image_url != lesson.cover_image_url:
        b2_storage.delete_object_for_url(old_cover_image_url)

    return lesson


@router.delete("/{lesson_id}", status_code=204)
def delete_lesson(
    lesson_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_instructor_or_admin),
) -> None:
    lesson = db.get(Lesson, lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    ensure_can_manage_course(db, current_user, lesson.course_id)
    video_url = lesson.video_url
    cover_image_url = lesson.cover_image_url
    db.delete(lesson)
    db.commit()
    b2_storage.delete_object_for_url(video_url)
    b2_storage.delete_object_for_url(cover_image_url)
