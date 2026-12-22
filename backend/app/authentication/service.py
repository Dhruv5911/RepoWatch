"""Business logic for registration and login."""
from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.authentication.security import create_access_token, hash_password, verify_password
from app.database.models import User
from app.schemas import TokenResponse, UserOut


def user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id, name=user.name, email=user.email, created_at=user.created_at,
        has_github_token=bool(user.github_token_encrypted),
        has_gemini_key=bool(user.gemini_key_encrypted),
    )


def token_response(user: User) -> TokenResponse:
    token, expires_in = create_access_token(user.id)
    return TokenResponse(access_token=token, expires_in=expires_in, user=user_out(user))


def register_user(db: Session, name: str, email: str, password: str) -> User:
    email = email.lower().strip()
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")
    user = User(name=name, email=email, password_hash=hash_password(password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def authenticate(db: Session, email: str, password: str) -> User:
    user = db.scalar(select(User).where(func.lower(User.email) == email.lower().strip()))
    # Same error for unknown email and wrong password (no account enumeration).
    if user is None or not verify_password(password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    return user
