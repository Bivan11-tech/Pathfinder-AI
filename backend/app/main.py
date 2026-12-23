import json
import logging
import sys
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.auth import router as auth_router
from app.api.chat import router as chat_router
from app.api.courses import router as courses_router
from app.api.dashboard import router as dashboard_router
from app.api.diagnostics import (
    admin_router as admin_diagnostics_router,
    router as diagnostics_router,
)
from app.api.feedback import router as feedback_router
from app.api.learning import router as learning_router
from app.api.mastery import router as mastery_router
from app.api.plans import router as plans_router
from app.api.practice import (
    admin_router as admin_practice_router,
    router as practice_router,
)
from app.api.resources import router as resources_router
from app.api.routes import router as api_router
from app.core.config import settings
from app.core.database import SessionLocal, init_db
from app.core.limiter import limiter
from app.services.rag_engine import RAGEngine
from app.services.seed_loader import load_seed_data


class _StructuredLogFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": self.formatTime(record, datefmt="%Y-%m-%dT%H:%M:%S%z"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def _configure_logging() -> logging.Logger:
    root = logging.getLogger()
    if not root.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(_StructuredLogFormatter())
        root.addHandler(handler)
    root.setLevel(logging.INFO)
    return logging.getLogger("pathfinder.api")


logger = _configure_logging()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        load_seed_data(db, force_reset=False)
        if settings.LLM_API_KEY:
            try:
                RAGEngine(db).index_knowledge_base()
            except Exception as exc:
                logger.warning("Knowledge base indexing skipped on startup: %s", exc)
    finally:
        db.close()
    yield


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": f"http_{exc.status_code}",
                    "message": str(exc.detail),
                    "request_id": getattr(request.state, "request_id", None),
                },
                "detail": exc.detail,
            },
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={
                "error": {
                    "code": "validation_error",
                    "message": "Request validation failed.",
                    "details": exc.errors(),
                    "request_id": getattr(request.state, "request_id", None),
                },
                "detail": exc.errors(),
            },
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        request_id = getattr(request.state, "request_id", None)
        logger.exception("Unhandled error [request_id=%s] %s %s", request_id, request.method, request.url.path)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": {
                    "code": "internal_server_error",
                    "message": "An unexpected error occurred.",
                    "request_id": request_id,
                },
                "detail": "An unexpected error occurred.",
            },
        )


def create_app() -> FastAPI:
    app = FastAPI(
        title="PathfinderAI — Personalized Learning & Academic Planning Engine",
        version="0.2.0",
        lifespan=lifespan,
    )

    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
    app.add_middleware(SlowAPIMiddleware)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    )

    @app.middleware("http")
    async def request_logging_middleware(request: Request, call_next):
        request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
        request.state.request_id = request_id
        start = time.perf_counter()
        response = await call_next(request)
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        response.headers["X-Request-ID"] = request_id
        logger.info(
            "request completed id=%s method=%s path=%s status=%s duration_ms=%s",
            request_id,
            request.method,
            request.url.path,
            response.status_code,
            duration_ms,
        )
        return response

    register_exception_handlers(app)

    app.include_router(auth_router)
    app.include_router(chat_router)
    app.include_router(dashboard_router)
    app.include_router(diagnostics_router)
    app.include_router(admin_diagnostics_router)
    app.include_router(courses_router)
    app.include_router(resources_router)
    app.include_router(learning_router)
    app.include_router(mastery_router)
    app.include_router(plans_router)
    app.include_router(practice_router)
    app.include_router(admin_practice_router)
    app.include_router(feedback_router)
    app.include_router(api_router)
    return app


app = create_app()
