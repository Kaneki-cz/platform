"""One student going through everything the app does for them, with images
stored the private way (b2:images/...). Every request must succeed: staff
accounts skip most checks, so a rule that wrongly blocks students (like the
image links that stayed grey for two months) only shows up here."""
import pytest

from app.services import b2_storage

IMG = "b2:images/diagram.png"
GRADE = "الصف الأول الثانوي"


@pytest.fixture()
def fake_storage(monkeypatch):
    monkeypatch.setattr(b2_storage, "b2_configured", lambda: True)
    monkeypatch.setattr(b2_storage, "generate_signed_video_url", lambda key: f"https://view.test/{key}")


@pytest.fixture()
def world(db, course, make_exam):
    from app.models.lesson_access_code import LessonAccessCode
    from app.models.question import Question
    from app.models.teacher import TeacherProfile

    teacher = TeacherProfile(subject_id=course.subject_id, name="Mr. Test", photo_url=IMG)
    db.add(teacher)
    db.flush()
    course.teacher_id = teacher.id
    course.cover_image_url = IMG
    lessons = sorted(course.lessons, key=lambda l: l.order_index)
    lessons[0].cover_image_url = IMG
    quiz = Question(
        lesson_id=lessons[0].id,
        prompt="Lesson quiz",
        question_type="multiple_choice",
        choices={"a": "A", "b": "B"},
        correct_answer="a",
        image_url=IMG,
        pause_at_seconds=30,
    )
    db.add(quiz)
    lessons[2].exempt_from_exam_gate = True
    db.add(LessonAccessCode(lesson_id=lessons[2].id, code="JOURNEY-1"))
    db.commit()
    exam = make_exam(course, n_questions=2, order_index=25)  # between lesson 2 and 3
    exam.questions[0].image_url = IMG
    db.commit()
    return {"course": course, "teacher": teacher, "lessons": lessons, "quiz": quiz, "exam": exam}


def ok(r, code=200):
    assert r.status_code == code, f"{r.request.method} {r.request.url.path} -> {r.status_code} {r.text[:200]}"
    return r.json() if r.content else None


def test_student_journey(client, make_user, auth, world, fake_storage):
    h = auth(make_user(email="journey@example.com"))
    course, lessons, exam = world["course"], world["lessons"], world["exam"]

    # Home and browsing.
    ok(client.get("/api/v1/auth/me", headers=h))
    ok(client.get("/api/v1/progress", headers=h))
    ok(client.get("/api/v1/progress/summary", headers=h))
    ok(client.get("/api/v1/ai/usage", headers=h))
    ok(client.get("/api/v1/students/me/code", headers=h))
    subjects = ok(client.get("/api/v1/subjects", headers=h))
    assert any(s["id"] == str(course.subject_id) for s in subjects)
    ok(client.get(f"/api/v1/subjects/{course.subject_id}", headers=h))
    ok(client.get(f"/api/v1/subjects/{course.subject_id}/teachers", headers=h))
    ok(client.get("/api/v1/courses", headers=h))
    detail = ok(client.get(f"/api/v1/courses/{course.id}", headers=h))
    assert detail["lessons"], "chapter shows its lectures"

    # Every stored image the student is shown can be opened.
    def image_link(stored):
        assert stored and stored.startswith("b2:")
        return ok(client.get(f"/api/v1/uploads/video-url?key={stored[3:]}", headers=h))["url"]

    image_link(detail["cover_image_url"])
    teachers = ok(client.get(f"/api/v1/subjects/{course.subject_id}/teachers", headers=h))
    image_link(next(t for t in teachers if t["id"] == str(world["teacher"].id))["photo_url"])

    # Enrollment for this teacher, then the first lecture with its quiz.
    tid = world["teacher"].id
    ok(client.get(f"/api/v1/enrollment/{tid}", headers=h))
    ok(client.get(f"/api/v1/teachers/{tid}/groups", headers=h))
    ok(client.post(f"/api/v1/enrollment/{tid}", headers=h, json={"full_name_ar": "طالب تجربة", "grade": GRADE}))
    lesson = ok(client.get(f"/api/v1/lessons/{lessons[0].id}", headers=h))
    assert lesson["video_url"]
    quiz = ok(client.get(f"/api/v1/lessons/{lessons[0].id}/questions", headers=h))
    assert len(quiz) == 1
    image_link(quiz[0]["image_url"])
    ok(client.post(f"/api/v1/questions/{quiz[0]['id']}/attempts", headers=h, json={"submitted_answer": "a"}))
    ok(client.put("/api/v1/progress", headers=h, json={"lesson_id": str(lessons[0].id), "completion_percent": 100}))
    ok(client.post("/api/v1/progress/skip", headers=h, json={"lesson_id": str(lessons[1].id), "skipped_seconds": 40}))

    # The exam, with its image question, start to result.
    ok(client.get(f"/api/v1/exams/{exam.id}/status", headers=h))
    started = ok(client.post(f"/api/v1/exams/{exam.id}/start", headers=h))
    with_image = [q for q in started["questions"] if q["image_url"]]
    assert with_image, "exam question keeps its image"
    image_link(with_image[0]["image_url"])
    attempt = started["attempt_id"]
    answers = {q["id"]: "a" for q in started["questions"]}
    ok(client.put(f"/api/v1/exams/attempts/{attempt}/draft", headers=h, json={"answers": answers}), 204)
    submitted = ok(
        client.post(
            f"/api/v1/exams/attempts/{attempt}/submit",
            headers=h,
            json={"answers": [{"question_id": k, "submitted_answer": v} for k, v in answers.items()]},
        )
    )
    assert submitted["passed"]
    result = ok(client.get(f"/api/v1/exams/attempts/{attempt}/result", headers=h))
    assert result["answers"]

    # Past the exam: the code-locked lecture opens after redeeming its code.
    locked = ok(client.get(f"/api/v1/lessons/{lessons[2].id}", headers=h))
    assert locked["video_url"] is None
    ok(client.post("/api/v1/lessons/redeem", headers=h, json={"code": "JOURNEY-1"}))
    opened = ok(client.get(f"/api/v1/lessons/{lessons[2].id}", headers=h))
    assert opened["video_url"]
