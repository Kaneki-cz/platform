"""Students get links for images (question diagrams, covers, teacher
photos) without naming a lecture; videos still need the lecture and its
lock check."""
import pytest

from app.services import b2_storage


@pytest.fixture()
def fake_storage(monkeypatch):
    monkeypatch.setattr(b2_storage, "b2_configured", lambda: True)
    monkeypatch.setattr(b2_storage, "generate_signed_video_url", lambda key: f"https://view.test/{key}")


def test_student_gets_image_link_without_lecture(client, make_user, auth, fake_storage):
    r = client.get("/api/v1/uploads/video-url?key=images/abc.png", headers=auth(make_user()))
    assert r.status_code == 200
    assert r.json()["url"] == "https://view.test/images/abc.png"


def test_student_still_needs_lecture_for_video(client, make_user, auth, fake_storage):
    h = auth(make_user())
    r = client.get("/api/v1/uploads/video-url?key=videos/x.mp4", headers=h)
    assert r.status_code == 400
    # A path trick dressed up as an image doesn't skip the check either.
    r = client.get("/api/v1/uploads/video-url?key=images/../videos/x.mp4", headers=h)
    assert r.status_code == 400


def test_other_students_answer_photos_stay_closed(client, make_user, auth, fake_storage):
    r = client.get("/api/v1/uploads/video-url?key=answers/someone/q.jpg", headers=auth(make_user()))
    assert r.status_code == 400
