"""Business logic for registration, email OTP verification, and login."""
from datetime import datetime, timezone
import secrets
import uuid

from fastapi import HTTPException, status
import jwt
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.authentication.mailer import send_registration_otp
from app.authentication.security import (
    create_access_token,
    create_otp_token,
    decode_otp_token,
    hash_otp,
    hash_password,
    verify_otp_hash,
    verify_password,
)
from app.core.config import get_settings
from app.database.models import EmailOTP, RevokedToken, User
from app.schemas import RegisterOTPResponse, TokenResponse, UserOut

# Precomputed dummy bcrypt hash so unknown-email logins spend the same CPU time as real ones.
_DUMMY_PASSWORD_HASH = hash_password("repowatch-dummy-timing-guard")


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id, name=user.name, email=user.email, created_at=user.created_at,
        has_github_token=bool(user.github_token_encrypted),
        has_gemini_key=bool(user.gemini_key_encrypted),
        email_verified=bool(user.email_verified),
    )


def token_response(user: User) -> TokenResponse:
    token, expires_in = create_access_token(user.id)
    return TokenResponse(access_token=token, expires_in=expires_in, user=user_out(user))


def register_user(
    db: Session, name: str, email: str, password: str, email_verified: bool = False
) -> User:
    email = email.lower().strip()
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")
    user = User(
        name=name,
        email=email,
        password_hash=hash_password(password),
        email_verified=email_verified,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")
    db.refresh(user)
    return user


def request_registration_otp(db: Session, name: str, email: str, password: str) -> RegisterOTPResponse:
    settings = get_settings()
    email = email.lower().strip()
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")

    now = datetime.now(timezone.utc)
    cooldown = max(0, int(settings.otp_resend_cooldown_seconds))
    if cooldown > 0:
        latest = db.scalar(
            select(EmailOTP)
            .where(EmailOTP.email == email, EmailOTP.used.is_(False))
            .order_by(EmailOTP.created_at.desc())
            .limit(1)
        )
        if latest is not None:
            elapsed = (now - _as_utc(latest.created_at)).total_seconds()
            if elapsed < cooldown:
                retry_after = int(cooldown - elapsed) + 1
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Please wait {retry_after}s before requesting another verification code.",
                    headers={"Retry-After": str(retry_after)},
                )

    otp = f"{secrets.randbelow(1_000_000):06d}"
    jti = uuid.uuid4().hex
    otp_hash = hash_otp(jti, email, otp)
    delivery_mode, dev_otp = send_registration_otp(email, name, otp, settings.otp_expire_minutes)
    otp_token, expires_at = create_otp_token(jti, email, otp_hash, settings.otp_expire_minutes)

    db.execute(
        update(EmailOTP)
        .where(EmailOTP.email == email, EmailOTP.used.is_(False))
        .values(used=True)
    )
    db.add(
        EmailOTP(
            jti=jti,
            email=email,
            otp_hash=otp_hash,
            attempts=0,
            max_attempts=settings.otp_max_attempts,
            used=False,
            created_at=now,
            expires_at=expires_at,
        )
    )
    db.commit()

    message = (
        f"Verification code sent to {email}."
        if delivery_mode == "email"
        else "Email provider not configured — use the preview code below to finish creating your account."
    )
    return RegisterOTPResponse(
        otp_token=otp_token,
        email=email,
        expires_in=settings.otp_expire_minutes * 60,
        resend_in=cooldown,
        delivery_mode=delivery_mode,
        dev_otp=dev_otp,
        message=message,
    )


def verify_registration_otp_and_register(
    db: Session, name: str, email: str, password: str, otp: str, otp_token: str
) -> User:
    settings = get_settings()
    email = email.lower().strip()
    otp = otp.strip()

    try:
        payload = decode_otp_token(otp_token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code expired. Please request a new code.",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid verification session. Please request a new code.",
        )

    if payload["email"].lower().strip() != email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code does not match this email address.",
        )

    jti = payload["jti"]
    if db.get(RevokedToken, jti) is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code already used. Please request a new code.",
        )

    row = db.get(EmailOTP, jti)
    if row is not None:
        if row.used:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Verification code already used. Please request a new code.",
            )
        if row.attempts >= row.max_attempts:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed attempts. Please request a new verification code.",
            )

    if not verify_otp_hash(jti, email, otp, payload["otp_hash"]):
        if row is not None:
            row.attempts += 1
            remaining = max(0, row.max_attempts - row.attempts)
            db.commit()
        else:
            exp_dt = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
            db.add(
                EmailOTP(
                    jti=jti,
                    email=email,
                    otp_hash=payload["otp_hash"],
                    attempts=1,
                    max_attempts=settings.otp_max_attempts,
                    used=False,
                    created_at=datetime.now(timezone.utc),
                    expires_at=exp_dt,
                )
            )
            db.commit()
            remaining = max(0, settings.otp_max_attempts - 1)
        if remaining == 0:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed attempts. Please request a new verification code.",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid verification code ({remaining} attempts remaining).",
        )

    if row is not None:
        row.used = True
    exp_dt = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
    if db.get(RevokedToken, jti) is None:
        db.add(RevokedToken(jti=jti, expires_at=exp_dt))
    return register_user(db, name, email, password, email_verified=True)


def authenticate(db: Session, email: str, password: str) -> User:
    user = db.scalar(select(User).where(func.lower(User.email) == email.lower().strip()))
    ok = verify_password(password, user.password_hash if user else _DUMMY_PASSWORD_HASH)
    # Same error and comparable timing for unknown email and wrong password.
    if user is None or not ok:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    return user
