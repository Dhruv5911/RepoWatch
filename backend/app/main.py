"""FastAPI application entry point."""
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import analyses, auth, chat, dashboard, github, issues, repositories, system, tests
from app.core.config import get_settings
from app.core.logging import configure_logging, get_logger
from app.database.session import init_db

log = get_logger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    configure_logging(settings.log_level)
    init_db()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.version,
        description="AI-powered code review, security analysis, test generation, and RAG assistant.",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
        t0 = time.monotonic()
        try:
            response = await call_next(request)
        except Exception:
            log.exception("Unhandled error [%s] %s %s", req_id, request.method, request.url.path)
            return JSONResponse(status_code=500, content={"detail": "Internal server error"},
                                headers={"X-Request-ID": req_id})
        ms = int((time.monotonic() - t0) * 1000)
        response.headers["X-Request-ID"] = req_id
        log.info("%s %s -> %s (%dms) [%s]", request.method, request.url.path, response.status_code, ms, req_id)
        return response
    for r in (
        system.router,
        auth.router,
        github.router,
        repositories.router,
        analyses.router,
        issues.router,
        tests.router,
        dashboard.router,
        chat.router,
    ):
        app.include_router(r, prefix="/api")
    return app


app = create_app()
