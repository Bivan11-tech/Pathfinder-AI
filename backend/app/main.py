from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends
from sqlalchemy.orm import Session
import os
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes import router as api_router
from app.core.config import settings
from app.core.database import SessionLocal, init_db
from app.services.rag_engine import RAGEngine
from app.services.seed_loader import load_seed_data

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
                print(f"[WARN] Knowledge base indexing skipped on startup: {exc}")
    finally:
        db.close()
    yield


app = FastAPI(
    title="PathfinderAI — Personalized Learning & Academic Planning Engine",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)