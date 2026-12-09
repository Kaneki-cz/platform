"""The chapter screen's exam card says what the student can actually do:
a new student is never told to "retake" an exam they never opened."""


def _card(client, h, course, exam):
    detail = client.get(f"/api/v1/courses/{course.id}", headers=h).json()
    return next(e for e in detail["exams"] if e["id"] == str(exam.id))


def _submit(client, h, exam, answer):
    started = client.post(f"/api/v1/exams/{exam.id}/start", headers=h).json()
    body = {"answers": [{"question_id": q["id"], "submitted_answer": answer} for q in started["questions"]]}
    assert client.post(f"/api/v1/exams/attempts/{started['attempt_id']}/submit", headers=h, json=body).status_code == 200


def test_card_follows_the_student(client, db, make_user, auth, course, make_exam):
    exam = make_exam(course, n_questions=2)
    h = auth(make_user(email="card@example.com"))

    card = _card(client, h, course, exam)
    assert (card["student_state"], card["passed"]) == ("start", None)

    client.post(f"/api/v1/exams/{exam.id}/start", headers=h)
    assert _card(client, h, course, exam)["student_state"] == "resume"

    started = client.post(f"/api/v1/exams/{exam.id}/start", headers=h).json()  # resumes the same attempt
    body = {"answers": [{"question_id": q["id"], "submitted_answer": "b"} for q in started["questions"]]}
    client.post(f"/api/v1/exams/attempts/{started['attempt_id']}/submit", headers=h, json=body)
    card = _card(client, h, course, exam)
    assert (card["student_state"], card["passed"]) == ("retake", False)

    _submit(client, h, exam, "a")
    card = _card(client, h, course, exam)
    assert (card["student_state"], card["passed"], card["best_score_percent"]) == ("passed", True, 100)


def test_waiting_for_grading(client, db, make_user, auth, course, make_exam):
    from app.models.exam import ExamAttempt

    exam = make_exam(course, n_questions=1)
    user = make_user(email="pending@example.com")
    _submit(client, auth(user), exam, "b")
    attempt = db.query(ExamAttempt).filter(ExamAttempt.user_id == user.id).one()
    attempt.pending_review = True
    db.commit()
    assert _card(client, auth(user), course, exam)["student_state"] == "pending"


def test_staff_get_no_state(client, make_user, auth, course, make_exam):
    exam = make_exam(course, n_questions=1)
    card = _card(client, auth(make_user("admin")), course, exam)
    assert card["student_state"] is None and card["passed"] is None
