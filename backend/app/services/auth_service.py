from datetime import datetime, timezone
import uuid

import jwt
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    REFRESH_TOKEN_TYPE,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    hash_token,
    utc_now,
    verify_password,
)
from app.models.db_models import RefreshToken, Student, User


def normalize_email(email: str) -> str:
    return email.strip().lower()


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def serialize_user(db: Session, user: User) -> dict:
    student = db.query(Student).filter(Student.user_id == user.user_id).first()
    return {
        "user_id": user.user_id,
        "email": user.email,
        "role": user.role,
        "is_active": user.is_active,
        "student_id": student.student_id if student else None,
        "created_at": user.created_at,
    }


def _issue_tokens(db: Session, user: User) -> dict:
    access_token, _ = create_access_token(subject=user.user_id, role=user.role)
    refresh_token, jti, refresh_exp = create_refresh_token(subject=user.user_id, role=user.role)

    db.add(
        RefreshToken(
            user_id=user.user_id,
            token_jti=jti,
            token_hash=hash_token(refresh_token),
            expires_at=refresh_exp,
            revoked=False,
        )
    )
    db.commit()

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    }


class AuthService:
    def __init__(self, db: Session):
        self.db = db

    def register(self, email: str, password: str) -> dict:
        normalized = normalize_email(email)
        existing = self.db.query(User).filter(User.email == normalized).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists.",
            )

        user = User(
            user_id=f"usr_{uuid.uuid4().hex[:16]}",
            email=normalized,
            password_hash=hash_password(password),
            role="student",
            is_active=True,
        )
        self.db.add(user)
        self.db.flush()
        tokens = _issue_tokens(self.db, user)
        self.db.refresh(user)
        return {"user": serialize_user(self.db, user), "tokens": tokens}

    def login(self, email: str, password: str) -> dict:
        normalized = normalize_email(email)
        user = self.db.query(User).filter(User.email == normalized).first()
        if not user or not verify_password(password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
            )
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User account is inactive.",
            )
        tokens = _issue_tokens(self.db, user)
        return {"user": serialize_user(self.db, user), "tokens": tokens}

    def refresh(self, refresh_token: str) -> dict:
        try:
            payload = decode_token(refresh_token, expected_type=REFRESH_TOKEN_TYPE)
        except jwt.ExpiredSignatureError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token has expired.",
            )
        except jwt.InvalidTokenError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid refresh token.",
            )

        jti = payload.get("jti")
        user_id = payload.get("sub")
        if not jti or not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid refresh token claims.",
            )

        stored = (
            self.db.query(RefreshToken)
            .filter(
                RefreshToken.token_jti == jti,
                RefreshToken.user_id == user_id,
            )
            .first()
        )
        if not stored or stored.revoked or stored.token_hash != hash_token(refresh_token):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token has been revoked or is invalid.",
            )
        if _as_utc(stored.expires_at) <= utc_now():
            stored.revoked = True
            stored.revoked_at = utc_now()
            self.db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token has expired.",
            )

        user = self.db.query(User).filter(User.user_id == user_id).first()
        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User account is unavailable.",
            )

        # Rotate: revoke old refresh token and issue new pair in one transaction
        stored.revoked = True
        stored.revoked_at = utc_now()
        tokens = _issue_tokens(self.db, user)
        return tokens

    def logout(self, user: User, refresh_token: str | None = None) -> dict:
        now = utc_now()
        revoked_count = 0

        if refresh_token:
            token_hash = hash_token(refresh_token)
            stored = (
                self.db.query(RefreshToken)
                .filter(
                    RefreshToken.user_id == user.user_id,
                    RefreshToken.token_hash == token_hash,
                    RefreshToken.revoked.is_(False),
                )
                .first()
            )
            if stored:
                stored.revoked = True
                stored.revoked_at = now
                revoked_count = 1
        else:
            revoked_count = (
                self.db.query(RefreshToken)
                .filter(
                    RefreshToken.user_id == user.user_id,
                    RefreshToken.revoked.is_(False),
                )
                .update({"revoked": True, "revoked_at": now})
            )

        self.db.commit()
        return {"status": "logged_out", "revoked_tokens": revoked_count}
