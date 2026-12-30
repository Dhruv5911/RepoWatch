"""End-to-end API tests using FastAPI TestClient and an isolated SQLite test database."""
import os
import tempfile

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.rate_limit import ALL_LIMITERS
from app.database.session import Base, configure_engine, engine
from app.main import app


@pytest.fixture(autouse=True)
def isolated_db(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    configure_engine(f"sqlite:///{path}")
    from app.database import models  # noqa: F401
    from app.database.session import engine as test_engine
    Base.metadata.create_all(bind=test_engine)
    for lim in ALL_LIMITERS:
        lim.reset()
    yield
    test_engine.dispose()
    os.unlink(path)
    get_settings.cache_clear()


def test_health_and_auth_and_demo_flow():
    with TestClient(app) as client:
        # Health
        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"
        assert "fallback_model" in h.json()
        assert h.json()["otp_required"] is True

        # Register via 2-step email OTP verification
        otp_req = client.post("/api/auth/register/request-otp", json={
            "name": "Ada Lovelace",
            "email": "ada@example.com",
            "password": "securepassword123",
        })
        assert otp_req.status_code == 200
        otp_body = otp_req.json()
        assert otp_body["delivery_mode"] == "preview"
        assert len(otp_body["dev_otp"]) == 6

        reg = client.post("/api/auth/register/verify-otp", json={
            "name": "Ada Lovelace",
            "email": "ada@example.com",
            "password": "securepassword123",
            "otp": otp_body["dev_otp"],
            "otp_token": otp_body["otp_token"],
        })
        assert reg.status_code == 201
        assert reg.json()["user"]["email_verified"] is True
        token = reg.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Me
        me = client.get("/api/auth/me", headers=headers)
        assert me.status_code == 200
        assert me.json()["email"] == "ada@example.com"

        # Demo analysis (TestClient runs BackgroundTasks synchronously before returning)
        demo = client.post("/api/analyses/demo", headers=headers)
        assert demo.status_code == 202
        aid = demo.json()["id"]

        detail = client.get(f"/api/analyses/{aid}", headers=headers)
        assert detail.status_code == 200
        data = detail.json()
        assert data["status"] == "completed"
        assert data["mode"] == "demo"
        assert data["total_issues"] > 0

        # Issues + human verification
        issues = client.get(f"/api/analyses/{aid}/issues", headers=headers).json()
        assert len(issues) > 0
        first_id = issues[0]["id"]
        patched = client.patch(f"/api/issues/{first_id}", json={"verification_status": "confirmed"}, headers=headers)
        assert patched.status_code == 200
        assert patched.json()["verification_status"] == "confirmed"

        # Dashboard stats
        stats = client.get("/api/dashboard/stats", headers=headers)
        assert stats.status_code == 200
        assert stats.json()["total_repositories"] == 1

        # RAG assistant (retrieval_only if no key, or ai if key set)
        repo_id = data["repository_id"]
        chat = client.post("/api/chat", json={
            "repository_id": repo_id,
            "analysis_id": aid,
            "message": "Where is the SQL injection in auth.py?",
            "history": [],
        }, headers=headers)
        assert chat.status_code == 200
        assert len(chat.json()["sources"]) > 0

        # Export analysis as SARIF, Markdown, and JSON
        sarif = client.get(f"/api/analyses/{aid}/export?format=sarif", headers=headers)
        assert sarif.status_code == 200
        assert sarif.json()["version"] == "2.1.0"
        assert len(sarif.json()["runs"][0]["results"]) > 0

        md = client.get(f"/api/analyses/{aid}/export?format=markdown", headers=headers)
        assert md.status_code == 200
        assert "# RepoWatch Report" in md.text

        src_file = client.get(f"/api/analyses/{aid}/source?path=app/auth.py", headers=headers)
        assert src_file.status_code == 200
        assert "authenticate_user" in src_file.json()["content"]

        # Bulk triage + second demo run comparison
        bulk = client.patch("/api/issues/bulk", json={
            "issue_ids": [i["id"] for i in issues[:2]],
            "verification_status": "confirmed",
        }, headers=headers)
        assert bulk.status_code == 200
        assert bulk.json()["updated"] == min(2, len(issues))

        demo2 = client.post("/api/analyses/demo", headers=headers)
        assert demo2.status_code == 202
        aid2 = demo2.json()["id"]
        cmp_res = client.get(f"/api/analyses/{aid2}/compare", headers=headers)
        assert cmp_res.status_code == 200
        assert cmp_res.json()["has_baseline"] is True
        assert cmp_res.json()["baseline_id"] == aid
        assert cmp_res.json()["unchanged_count"] == len(issues)

        # Logout revokes token
        out = client.post("/api/auth/logout", headers=headers)
        assert out.status_code == 204
        assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_health_includes_fallback_model_and_unauth_blocked():
    with TestClient(app) as client:
        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["fallback_model"] == get_settings().gemini_fallback_model
        assert client.get("/api/repositories").status_code == 401
        assert client.get("/api/dashboard/stats").status_code == 401
