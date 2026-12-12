from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends
from sqlalchemy.orm import Session
from app.core.database import init_db, SessionLocal, get_db
from app.services.seed_loader import load_seed_data

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        load_seed_data(db, force_reset=False)
    finally:
        db.close()
    yield

app = FastAPI(title="Personalized AI learning helper", lifespan=lifespan)

@app.get("/api/health")
def health_check():
    return {"status": "ok"}

@app.post("/api/admin/reset")
def reset_database(db: Session = Depends(get_db)):
    result = load_seed_data(db, force_reset=True)
    return {"message": "Database wiped and re-seeded", "detail": result}