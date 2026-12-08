"""Forgot-password (emailed code) and admin password reset."""
from datetime import datetime, timedelta, timezone

from app.models.user import User


def _login(client, email, password):
    return client.post("/api/v1/auth/login", data={"username": email, "password": password})


def _request_code(client, db, user) -> str:
    sent = []
    import app.api.routes.auth as auth_routes

    orig = auth_routes.send_password_reset_email
    auth_routes.send_password_reset_email = lambda to, code, name=None: sent.append((to, code))
    try:
        r = client.post("/api/v1/auth/forgot-password", json={"email": user.email})
    finally:
        auth_routes.send_password_reset_email = orig
    assert r.status_code == 200
    assert sent and sent[0][0] == user.email
    return sent[0][1]


def test_reset_with_emailed_code(client, db, make_user):
    user = make_user(email="reset-a@example.com")
    code = _request_code(client, db, user)

    r = client.post(
        "/api/v1/auth/reset-password",
        json={"email": user.email, "code": code, "new_password": "brand-new-pw"},
    )
    assert r.status_code == 200 and r.json()["access_token"]
    assert _login(client, user.email, "brand-new-pw").status_code == 200
    assert _login(client, user.email, "password123").status_code == 401

    # The code is single-use.
    r = client.post(
        "/api/v1/auth/reset-password",
        json={"email": user.email, "code": code, "new_password": "another-pw"},
    )
    assert r.status_code == 400


def test_unknown_email_looks_the_same(client, db):
    r = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@example.com"})
    assert r.status_code == 200
    r = client.post(
        "/api/v1/auth/reset-password",
        json={"email": "nobody@example.com", "code": "123456", "new_password": "whatever1"},
    )
    assert r.status_code == 400


def test_wrong_code_counts_and_locks(client, db, make_user):
    user = make_user(email="reset-b@example.com")
    code = _request_code(client, db, user)
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5):
        r = client.post(
            "/api/v1/auth/reset-password",
            json={"email": user.email, "code": wrong, "new_password": "brand-new-pw"},
        )
        assert r.status_code == 400
    # Even the right code is refused once the attempts are used up.
    r = client.post(
        "/api/v1/auth/reset-password",
        json={"email": user.email, "code": code, "new_password": "brand-new-pw"},
    )
    assert r.status_code == 400 and "Too many" in r.json()["detail"]
    assert _login(client, user.email, "password123").status_code == 200


def test_expired_code_refused(client, db, make_user):
    user = make_user(email="reset-c@example.com")
    code = _request_code(client, db, user)
    row = db.get(User, user.id)
    db.refresh(row)
    row.verification_code_expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.commit()
    r = client.post(
        "/api/v1/auth/reset-password",
        json={"email": user.email, "code": code, "new_password": "brand-new-pw"},
    )
    assert r.status_code == 400 and "expired" in r.json()["detail"]


def test_short_password_rejected(client, db, make_user):
    user = make_user(email="reset-d@example.com")
    code = _request_code(client, db, user)
    r = client.post(
        "/api/v1/auth/reset-password",
        json={"email": user.email, "code": code, "new_password": "123"},
    )
    assert r.status_code == 422


def test_resend_cooldown(client, db, make_user):
    user = make_user(email="reset-e@example.com")
    _request_code(client, db, user)
    r = client.post("/api/v1/auth/forgot-password", json={"email": user.email})
    assert r.status_code == 429


def test_admin_sets_password(client, db, make_user, auth):
    admin = make_user("admin")
    student = make_user()
    url = f"/api/v1/admin/users/{student.id}/password"

    assert client.put(url, json={"new_password": "set-by-admin"}, headers=auth(student)).status_code == 403
    assert client.put(url, json={"new_password": "123"}, headers=auth(admin)).status_code == 422

    r = client.put(url, json={"new_password": "set-by-admin"}, headers=auth(admin))
    assert r.status_code == 204
    assert _login(client, student.email, "set-by-admin").status_code == 200
    assert _login(client, student.email, "password123").status_code == 401
