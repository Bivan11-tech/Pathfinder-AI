from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.limiter import limiter
from app.models.db_models import User
from app.models.schemas import (
    AuthResponse,
    LoginRequest,
    LogoutRequest,
    RefreshTokenRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.services.auth_service import AuthService, serialize_user

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.LOGIN_RATE_LIMIT)
def register(
    request: Request,
    payload: RegisterRequest,
    db: Session = Depends(get_db),
):
    return AuthService(db).register(email=payload.email, password=payload.password)


@router.post("/login", response_model=AuthResponse)
@limiter.limit(settings.LOGIN_RATE_LIMIT)
def login(
    request: Request,
    payload: LoginRequest,
    db: Session = Depends(get_db),
):
    return AuthService(db).login(email=payload.email, password=payload.password)


@router.post("/refresh", response_model=TokenResponse)
@limiter.limit(settings.LOGIN_RATE_LIMIT)
def refresh_tokens(
    request: Request,
    payload: RefreshTokenRequest,
    db: Session = Depends(get_db),
):
    return AuthService(db).refresh(refresh_token=payload.refresh_token)


@router.post("/logout")
def logout(
    payload: LogoutRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    token = payload.refresh_token if payload else None
    return AuthService(db).logout(user=current_user, refresh_token=token)


@router.get("/me", response_model=UserResponse)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return serialize_user(db, current_user)
