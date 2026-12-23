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
    reg = client.post(
        "/api/auth/register",
        json={"name": "Tester", "email": "ws@example.com", "password": "strongpassword123"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    assert client.put("/api/auth/github-token", json={"token": " " * 20}, headers=headers).status_code == 422
    assert client.put("/api/auth/gemini-key", json={"key": " " * 30}, headers=headers).status_code == 422


def test_snippet_scanner_and_quality_score_recalc(tmp_path):
    client = _make_test_client(tmp_path)
    reg = client.post(
        "/api/auth/register",
        json={"name": "Dev", "email": "dev@example.com", "password": "strongpassword123"},
    )
    assert reg.status_code == 201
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
