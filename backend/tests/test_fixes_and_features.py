"""Regression tests for audited bug fixes and new features."""
import math
import time
from datetime import datetime, timedelta, timezone

import jwt
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.core.rate_limit import ALL_LIMITERS
from app.database.session import Base, SessionLocal, configure_engine, init_db
from app.main import create_app
from app.security.file_safety import classify_file
from app.security.sanitize import clamp_confidence, resolve_path


def _make_test_client(tmp_path):
    for lim in ALL_LIMITERS:
        lim.reset()
    db_file = tmp_path / "fixes_test.db"
    configure_engine(f"sqlite:///{db_file}")
    init_db()
    # Calling init_db repeatedly must stay safe and idempotent
    init_db()
    return TestClient(create_app())


def _register_with_otp(client: TestClient, name: str, email: str, password: str):
    req = client.post(
        "/api/auth/register/request-otp",
        json={"name": name, "email": email, "password": password},
    )
    assert req.status_code == 200, req.text
    meta = req.json()
    reg = client.post(
        "/api/auth/register/verify-otp",
        json={
            "name": name,
            "email": email,
            "password": password,
            "otp": meta["dev_otp"],
            "otp_token": meta["otp_token"],
        },
    )
    assert reg.status_code == 201, reg.text
    return reg, meta


def test_sensitive_files_inside_vendored_dirs_still_blocked():
    assert classify_file("env/.env", 50, 150_000) == (False, "sensitive")
    assert classify_file("build/id_rsa", 500, 150_000) == (False, "sensitive")
    assert classify_file("vendor/credentials.json", 200, 150_000) == (False, "sensitive")
    assert classify_file("node_modules/.npmrc", 100, 150_000) == (False, "sensitive")


def test_resolve_path_preserves_dotfiles_and_clamp_rejects_nan():
    known = {".github/workflows/ci.yml", ".eslintrc.json", "src/app.py"}
    assert resolve_path(".github/workflows/ci.yml", known) == ".github/workflows/ci.yml"
    assert resolve_path("./.eslintrc.json", known) == ".eslintrc.json"
    assert resolve_path("///src/app.py", known) == "src/app.py"
    assert clamp_confidence(float("nan")) is None
    assert clamp_confidence(float("inf")) is None
    assert clamp_confidence(0.0) == 0.0
    assert clamp_confidence(85) == 0.85


def test_production_config_rejects_default_secret():
    try:
        Settings(environment="production", secret_key="dev-insecure-change-me-in-production-32b")
        raise AssertionError("Expected ValidationError for default production secret")
    except ValueError:
        pass


def test_malformed_jwt_sub_returns_401(tmp_path):
    client = _make_test_client(tmp_path)
    settings = get_settings()
    bad_token = jwt.encode(
        {
            "sub": "not-an-int",
            "iat": datetime.now(timezone.utc),
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
            "jti": "bad-sub-jti",
            "type": "access",
        },
        settings.secret_key,
        algorithm="HS256",
    )
    resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {bad_token}"})
    assert resp.status_code == 401


def test_whitespace_keys_rejected_with_422(tmp_path):
    client = _make_test_client(tmp_path)
    reg, _ = _register_with_otp(client, "Tester", "ws@example.com", "strongpassword123")
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    assert client.put("/api/auth/github-token", json={"token": " " * 20}, headers=headers).status_code == 422
    assert client.put("/api/auth/gemini-key", json={"key": " " * 30}, headers=headers).status_code == 422


def test_snippet_scanner_and_quality_score_recalc(tmp_path):
    client = _make_test_client(tmp_path)
    reg, _ = _register_with_otp(client, "Dev", "dev@example.com", "strongpassword123")
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Python SQLi + hardcoded secret
    py_scan = client.post(
        "/api/analyses/snippet",
        headers=headers,
        json={
            "language": "Python",
            "filename": "auth.py",
            "code": (
                'API_SECRET_TOKEN = "demo-hardcoded-api-secret-998877"\n'
                "def get_u(conn, u):\n"
                "    return conn.execute(f\"SELECT * FROM users WHERE name = '{u}'\")\n"
            ),
            "use_ai": False,
        },
    )
    assert py_scan.status_code == 200
    body = py_scan.json()
    assert body["mode"] == "static_only"
    assert body["lines"] == 3
    assert body["duration_ms"] >= 0
    assert len(body["issues"]) >= 1
    assert 0 <= body["quality_score"] <= 100

    # JavaScript XSS
    js_scan = client.post(
        "/api/analyses/snippet",
        headers=headers,
        json={
            "language": "JavaScript",
            "filename": "ui.js",
            "code": "el.innerHTML = '<div>' + userInput + '</div>'\n",
            "use_ai": False,
        },
    )
    assert js_scan.status_code == 200
    assert any("HTML" in i["title"] or "XSS" in i["title"] for i in js_scan.json()["issues"])

    # Empty code -> 422
    assert client.post("/api/analyses/snippet", headers=headers, json={"code": "", "language": "Python"}).status_code == 422

    # Demo analysis -> mark issue false_positive -> score increases
    demo = client.post("/api/analyses/demo", headers=headers)
    assert demo.status_code == 202
    aid = demo.json()["id"]
    for _ in range(30):
        a = client.get(f"/api/analyses/{aid}", headers=headers).json()
        if a["status"] == "completed":
            break
        time.sleep(0.1)
    assert a["status"] == "completed"
    score_before = a["quality_score"]
    issues = client.get(f"/api/analyses/{aid}/issues", headers=headers).json()
    assert issues
    target = next((i for i in issues if i["severity"] in ("critical", "high")), issues[0])
    upd = client.patch(f"/api/issues/{target['id']}", headers=headers, json={"verification_status": "false_positive"})
    assert upd.status_code == 200
    a_after = client.get(f"/api/analyses/{aid}", headers=headers).json()
    assert a_after["quality_score"] > score_before

    # Cleanup test engine
    db = SessionLocal()
    db.close()
    assert math.isfinite(a_after["quality_score"])


def test_registration_otp_enforcement_and_security(tmp_path):
    client = _make_test_client(tmp_path)

    # 1. Direct register without OTP is blocked when REQUIRE_EMAIL_OTP=true
    blocked = client.post(
        "/api/auth/register",
        json={"name": "Direct", "email": "direct@example.com", "password": "strongpassword123"},
    )
    assert blocked.status_code == 400

    # 2. Request OTP & resend cooldown returns 429
    req = client.post(
        "/api/auth/register/request-otp",
        json={"name": "Otp User", "email": "otp@example.com", "password": "strongpassword123"},
    )
    assert req.status_code == 200
    meta = req.json()
    assert meta["delivery_mode"] == "preview"
    assert len(meta["dev_otp"]) == 6

    resend = client.post(
        "/api/auth/register/request-otp",
        json={"name": "Otp User", "email": "otp@example.com", "password": "strongpassword123"},
    )
    assert resend.status_code == 429

    # 3. Mismatched email rejected
    mismatch = client.post(
        "/api/auth/register/verify-otp",
        json={
            "name": "Otp User",
            "email": "other@example.com",
            "password": "strongpassword123",
            "otp": meta["dev_otp"],
            "otp_token": meta["otp_token"],
        },
    )
    assert mismatch.status_code == 400

    # 4. Valid OTP creates verified user; replaying same token fails with 400
    ok = client.post(
        "/api/auth/register/verify-otp",
        json={
            "name": "Otp User",
            "email": "otp@example.com",
            "password": "strongpassword123",
            "otp": meta["dev_otp"],
            "otp_token": meta["otp_token"],
        },
    )
    assert ok.status_code == 201
    assert ok.json()["user"]["email_verified"] is True

    replay = client.post(
        "/api/auth/register/verify-otp",
        json={
            "name": "Otp User",
            "email": "otp@example.com",
            "password": "strongpassword123",
            "otp": meta["dev_otp"],
            "otp_token": meta["otp_token"],
        },
    )
    assert replay.status_code == 400

    # 5. Duplicate email on request-otp returns 409
    dup = client.post(
        "/api/auth/register/request-otp",
        json={"name": "Otp User", "email": "otp@example.com", "password": "strongpassword123"},
    )
    assert dup.status_code == 409


def test_registration_otp_locks_out_after_max_attempts(tmp_path):
    client = _make_test_client(tmp_path)
    req = client.post(
        "/api/auth/register/request-otp",
        json={"name": "Lock Test", "email": "lock@example.com", "password": "strongpassword123"},
    )
    assert req.status_code == 200
    meta = req.json()
    wrong_otp = "000000" if meta["dev_otp"] != "000000" else "999999"

    for attempt in range(4):
        r = client.post(
            "/api/auth/register/verify-otp",
            json={
                "name": "Lock Test",
                "email": "lock@example.com",
                "password": "strongpassword123",
                "otp": wrong_otp,
                "otp_token": meta["otp_token"],
            },
        )
        assert r.status_code == 400, f"attempt {attempt + 1}: {r.status_code} {r.text}"

    # 5th wrong attempt triggers 429 lockout
    locked = client.post(
        "/api/auth/register/verify-otp",
        json={
            "name": "Lock Test",
            "email": "lock@example.com",
            "password": "strongpassword123",
            "otp": wrong_otp,
            "otp_token": meta["otp_token"],
        },
    )
    assert locked.status_code == 429

    # Even the correct OTP is now rejected because the challenge is locked
    after_lock = client.post(
        "/api/auth/register/verify-otp",
        json={
            "name": "Lock Test",
            "email": "lock@example.com",
            "password": "strongpassword123",
            "otp": meta["dev_otp"],
            "otp_token": meta["otp_token"],
        },
    )
    assert after_lock.status_code == 429


def test_mailer_escapes_html_in_recipient_name():
    from app.authentication.mailer import _build_email_bodies

    subject, text_body, html_body = _build_email_bodies("<script>alert(1)</script>", "123456", 10)
    assert "123456" in subject
    assert "123456" in text_body
    assert "123456" in html_body
    assert "<script>" not in html_body
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html_body


def test_mailer_resend_and_smtp_and_disabled_preview(monkeypatch):
    import smtplib
    from types import SimpleNamespace
    import httpx
    from fastapi import HTTPException
    from app.authentication.mailer import send_registration_otp

    get_settings.cache_clear()
    try:
        # 1. Resend provider
        monkeypatch.setenv("RESEND_API_KEY", "re_test_key_1234567890")
        monkeypatch.setenv("SMTP_HOST", "")
        monkeypatch.setenv("SMTP_USER", "")
        monkeypatch.setenv("SMTP_PASSWORD", "")
        get_settings.cache_clear()

        captured = {}

        def fake_post(url, headers=None, json=None, timeout=None):
            captured["url"] = url
            captured["json"] = json
            return SimpleNamespace(status_code=200, text='{"id":"em_1"}')

        monkeypatch.setattr(httpx, "post", fake_post)
        mode, dev_otp = send_registration_otp("user@example.com", "User", "654321", 10)
        assert (mode, dev_otp) == ("email", None)
        assert captured["url"] == "https://api.resend.com/emails"
        assert captured["json"]["to"] == ["user@example.com"]

        # 2. SMTP provider
        monkeypatch.setenv("RESEND_API_KEY", "")
        monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
        monkeypatch.setenv("SMTP_PORT", "587")
        monkeypatch.setenv("SMTP_USER", "bot@example.com")
        monkeypatch.setenv("SMTP_PASSWORD", "app-password")
        monkeypatch.setenv("SMTP_USE_TLS", "true")
        get_settings.cache_clear()

        calls = []

        class FakeSMTP:
            def __init__(self, host, port, timeout=None):
                calls.append(("init", host, port))

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def starttls(self):
                calls.append(("starttls",))

            def login(self, user, password):
                calls.append(("login", user))

            def send_message(self, msg):
                calls.append(("send", msg["To"]))

        monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
        mode, dev_otp = send_registration_otp("smtp@example.com", "User", "112233", 10)
        assert (mode, dev_otp) == ("email", None)
        assert ("starttls",) in calls
        assert ("login", "bot@example.com") in calls
        assert ("send", "smtp@example.com") in calls

        # 3. Preview disabled with no provider -> 503
        monkeypatch.setenv("SMTP_HOST", "")
        monkeypatch.setenv("SMTP_USER", "")
        monkeypatch.setenv("SMTP_PASSWORD", "")
        monkeypatch.setenv("OTP_ALLOW_DEV_PREVIEW", "false")
        get_settings.cache_clear()

        try:
            send_registration_otp("no@example.com", "User", "445566", 10)
            raise AssertionError("Expected HTTPException(503)")
        except HTTPException as exc:
            assert exc.status_code == 503
    finally:
        get_settings.cache_clear()
