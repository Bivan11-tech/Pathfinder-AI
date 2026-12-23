from datetime import timedelta
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.core.limiter import limiter
from app.core.security import (
    create_access_token,
    create_refresh_token,
    hash_password,
    verify_password,
)
from app.main import register_exception_handlers
from app.models.db_models import User
from tests.test_orchestration_and_api import _auth_headers, _build_test_app_and_db


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    limiter.reset()
    yield
    limiter.reset()


def test_password_hashing_uses_argon2():
    raw = "S3cure!Passw0rd"
    hashed = hash_password(raw)
    assert hashed != raw
    assert hashed.startswith("$argon2")
    assert verify_password(raw, hashed) is True
    assert verify_password("WrongPassword", hashed) is False


def test_production_config_validation():
    with pytest.raises(ValidationError):
        Settings(
            ENVIRONMENT="production",
            SECRET_KEY="short",
            ALLOWED_ORIGINS="https://app.example.com",
        )

    with pytest.raises(ValidationError):
        Settings(
            ENVIRONMENT="production",
            SECRET_KEY="a" * 40,
            FRONTEND_URL="",
            ALLOWED_ORIGINS="*",
        )

    prod = Settings(
        ENVIRONMENT="production",
        SECRET_KEY="a" * 40,
        FRONTEND_URL="https://app.example.com",
        ALLOWED_ORIGINS="https://app.example.com, https://admin.example.com/",
    )
    assert prod.cors_origins == ["https://app.example.com", "https://admin.example.com"]


def test_register_duplicate_login_me_refresh_and_logout():
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)

    # Register
    reg = client.post(
        "/api/auth/register",
        json={"email": "New.User@Example.EDU", "password": "MyPassword123!"},
    )
    assert reg.status_code == 201
    data = reg.json()
    assert data["user"]["email"] == "new.user@example.edu"
    assert data["user"]["role"] == "student"
    assert "password_hash" not in data["user"]
    access_token = data["tokens"]["access_token"]
    refresh_token = data["tokens"]["refresh_token"]

    # Stored hash is Argon2, never plaintext
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == "new.user@example.edu").first()
        assert user is not None
        assert user.password_hash.startswith("$argon2")
        assert user.password_hash != "MyPassword123!"
    finally:
        db.close()

    # Duplicate email (different casing)
    dup = client.post(
        "/api/auth/register",
        json={"email": "new.user@example.edu", "password": "AnotherPassword123!"},
    )
    assert dup.status_code == 409

    # Login success & failure
    bad_pw = client.post(
        "/api/auth/login",
        json={"email": "new.user@example.edu", "password": "WrongPassword!"},
    )
    assert bad_pw.status_code == 401

    bad_email = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.edu", "password": "MyPassword123!"},
    )
    assert bad_email.status_code == 401

    good_login = client.post(
        "/api/auth/login",
        json={"email": "new.user@example.edu", "password": "MyPassword123!"},
    )
    assert good_login.status_code == 200
    assert good_login.json()["tokens"]["access_token"]

    # /me works with access token
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {access_token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "new.user@example.edu"

    # Refresh token rejected as access token
    wrong_type = client.get("/api/auth/me", headers={"Authorization": f"Bearer {refresh_token}"})
    assert wrong_type.status_code == 401

    # Refresh rotates tokens and revokes old one
    refreshed = client.post("/api/auth/refresh", json={"refresh_token": refresh_token})
    assert refreshed.status_code == 200
    new_refresh = refreshed.json()["refresh_token"]
    new_access = refreshed.json()["access_token"]
    assert new_refresh != refresh_token

    reused = client.post("/api/auth/refresh", json={"refresh_token": refresh_token})
    assert reused.status_code == 401

    # Logout revokes current refresh token
    logout = client.post(
        "/api/auth/logout",
        json={"refresh_token": new_refresh},
        headers={"Authorization": f"Bearer {new_access}"},
    )
    assert logout.status_code == 200
    assert logout.json()["revoked_tokens"] == 1

    after_logout = client.post("/api/auth/refresh", json={"refresh_token": new_refresh})
    assert after_logout.status_code == 401


def test_expired_tokens_are_rejected():
    app, _ = _build_test_app_and_db()
    client = TestClient(app)

    expired_access, _ = create_access_token(
        subject="usr_s1024",
        role="student",
        expires_delta=timedelta(seconds=-5),
    )
    resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_access}"})
    assert resp.status_code == 401
    assert "expired" in resp.json()["detail"].lower()

    expired_refresh, _, _ = create_refresh_token(
        subject="usr_s1024",
        role="student",
        expires_delta=timedelta(seconds=-5),
    )
    resp_ref = client.post("/api/auth/refresh", json={"refresh_token": expired_refresh})
    assert resp_ref.status_code == 401


def test_inactive_user_cannot_login_or_access():
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.user_id == "usr_s1024").first()
        user.is_active = False
        db.commit()
    finally:
        db.close()

    login = client.post(
        "/api/auth/login",
        json={"email": "s1024@example.edu", "password": "StrongPass123!"},
    )
    assert login.status_code == 403

    resp = client.get("/api/auth/me", headers=_auth_headers("usr_s1024", "student"))
    assert resp.status_code == 403


def test_authorization_ownership_and_admin_restrictions():
    app, _ = _build_test_app_and_db()
    client = TestClient(app)

    # Unauthenticated access blocked
    assert client.get("/api/students/S1024/diagnostic").status_code == 401
    assert client.get("/api/students/S1024/plan").status_code == 401
    assert client.post("/api/chat/S1024", json={"message": "hi"}).status_code == 401
    assert client.get("/api/admin/students/S1024").status_code == 401
    assert client.post("/api/admin/reset").status_code == 401

    s1024_headers = _auth_headers("usr_s1024", "student")
    admin_headers = _auth_headers("usr_admin", "admin")

    # Student can access own diagnostic
    own = client.get("/api/students/S1024/diagnostic", headers=s1024_headers)
    assert own.status_code == 200

    # Student CANNOT access another student's data by swapping student_id
    other = client.get("/api/students/S2048/diagnostic", headers=s1024_headers)
    assert other.status_code == 403

    # Non-existent student ID also returns 403 for students (prevents enumeration)
    missing = client.get("/api/students/S9999/diagnostic", headers=s1024_headers)
    assert missing.status_code == 403

    # Student CANNOT access admin endpoints
    assert client.get("/api/admin/students/S1024", headers=s1024_headers).status_code == 403
    assert client.put("/api/admin/students/S1024", json={"replan": False}, headers=s1024_headers).status_code == 403
    assert client.post("/api/admin/reset", headers=s1024_headers).status_code == 403

    # Admin CAN access student and admin endpoints
    assert client.get("/api/admin/students/S1024", headers=admin_headers).status_code == 200
    assert client.get("/api/students/S2048/diagnostic", headers=admin_headers).status_code == 200
    assert client.get("/api/admin/students/S9999", headers=admin_headers).status_code == 404


def test_onboarding_links_user_and_prevents_duplicate_profile():
    app, _ = _build_test_app_and_db()
    client = TestClient(app)

    reg = client.post(
        "/api/auth/register",
        json={"email": "onboard@example.edu", "password": "Password123!"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['tokens']['access_token']}"}

    payload = {
        "student_id": "S3000",
        "name": "Kabir Nair",
        "branch": "CSE",
        "current_year": 2,
        "current_semester": 3,
        "cgpa": 8.2,
        "completed_courses": ["CS101"],
        "target_goal": "SDE",
        "weekly_hours_available": 10.0,
        "initial_skills": [
            {"skill_id": "dsa", "proficiency_score": 99.0, "source_type": "diagnostic_quiz"}
        ],
    }
    first = client.post("/api/students/onboard", json=payload, headers=headers)
    assert first.status_code == 201
    # Students must not self-certify verified evidence during onboarding
    assert first.json()["proficiencies"]["dsa"]["max_reliability"] == 0.3

    me = client.get("/api/auth/me", headers=headers)
    assert me.json()["student_id"] == "S3000"

    second = client.post(
        "/api/students/onboard",
        json={**payload, "student_id": "S3001"},
        headers=headers,
    )
    assert second.status_code == 409


def test_health_and_centralized_exception_handler():
    app, _ = _build_test_app_and_db()
    register_exception_handlers(app)

    @app.get("/api/boom")
    def boom():
        raise RuntimeError("secret-db-password-leak")

    client = TestClient(app, raise_server_exceptions=False)

    health = client.get("/api/health")
    assert health.status_code == 200
    body = health.json()
    assert body["database_connected"] is True
    assert "llm_configured" in body
    assert "DATABASE_URL" not in str(body)
    assert "SECRET_KEY" not in str(body)

    err = client.get("/api/boom")
    assert err.status_code == 500
    assert "secret-db-password-leak" not in err.text
    assert err.json()["error"]["code"] == "internal_server_error"


def test_login_rate_limiting():
    app, _ = _build_test_app_and_db()
    client = TestClient(app)

    statuses = [
        client.post(
            "/api/auth/login",
            json={"email": "nobody@example.edu", "password": "wrongpassword"},
        ).status_code
        for _ in range(11)
    ]
    assert 429 in statuses
