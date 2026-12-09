"""A locked lecture (earlier exam not passed, or access code not redeemed)
hands a student neither its video, its text nor its quiz. Staff always see
everything."""
import pytest


def _lessons(course):
    return sorted(course.lessons, key=lambda l: l.order_index)


@pytest.fixture()
def lesson_with_text_and_quiz(db, course):
    from app.models.question import Question

    second = _lessons(course)[1]
    second.content = "Secret notes for lesson 2"
    db.add(
        Question(
            lesson_id=second.id,
            prompt="Lesson 2 quiz",
            question_type="multiple_choice",
            choices={"a": "A", "b": "B"},
            correct_answer="a",
        )
    )
    db.commit()
    return second


def _get(client, h, lesson):
    detail = client.get(f"/api/v1/lessons/{lesson.id}", headers=h).json()
    quiz = client.get(f"/api/v1/lessons/{lesson.id}/questions", headers=h).json()
    return detail, quiz


def test_exam_locked_lecture_hides_text_and_quiz(client, db, make_user, auth, course, make_exam, lesson_with_text_and_quiz):
    make_exam(course, n_questions=1, order_index=15)  # between lesson 1 and 2
    student = auth(make_user())

    detail, quiz = _get(client, student, lesson_with_text_and_quiz)
    assert detail["locked_by_exam"] is True
    assert detail["content"] is None and detail["video_url"] is None
    assert quiz == []

    admin = auth(make_user("admin"))
    detail, quiz = _get(client, admin, lesson_with_text_and_quiz)
    assert detail["content"] == "Secret notes for lesson 2" and len(quiz) == 1


def test_code_locked_lecture_opens_after_redeeming(client, db, make_user, auth, course, lesson_with_text_and_quiz):
    from app.models.lesson_access_code import LessonAccessCode

    student_user = make_user()
    student = auth(student_user)
    code = LessonAccessCode(lesson_id=lesson_with_text_and_quiz.id, code="TEST-CODE-1")
    db.add(code)
    db.commit()

    detail, quiz = _get(client, student, lesson_with_text_and_quiz)
    assert detail["requires_code"] is True and detail["code_unlocked"] is False
    assert detail["content"] is None and quiz == []

    code.redeemed_by_user_id = student_user.id
    db.commit()

    detail, quiz = _get(client, student, lesson_with_text_and_quiz)
    assert detail["code_unlocked"] is True
    assert detail["content"] == "Secret notes for lesson 2" and len(quiz) == 1


def test_open_lecture_still_shows_everything(client, make_user, auth, course, lesson_with_text_and_quiz):
    detail, quiz = _get(client, auth(make_user()), lesson_with_text_and_quiz)
    assert detail["locked_by_exam"] is False
    assert detail["content"] == "Secret notes for lesson 2" and detail["video_url"] and len(quiz) == 1
