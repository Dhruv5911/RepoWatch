"""System health endpoint."""
from fastapi import APIRouter

from app.analysis.semgrep_runner import semgrep_available
from app.core.config import get_settings

router = APIRouter(tags=["System"])


@router.get("/health")
def health():
    s = get_settings()
    try:
        import langgraph  # noqa: F401
        lg = True
    except ImportError:
        lg = False
    db_kind = "postgresql" if "postgres" in s.database_url.lower() else "sqlite"
    return {
        "status": "ok",
        "version": s.version,
        "ai_enabled": s.ai_enabled,
        "model": s.gemini_model,
        "fallback_model": s.gemini_fallback_model,
        "semgrep_available": semgrep_available(),
        "langgraph_available": lg,
        "database": db_kind,
        "otp_required": s.require_email_otp,
        "email_delivery_configured": s.email_delivery_configured,
        "author": "Dhruv Saldi (@Dhruv5911)",
        "canonical_url": "https://repowatch-alpha.vercel.app",
    }
