"""Password hashing, JWT handling and encryption of stored GitHub tokens."""
import base64
import hashlib
import hmac
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings

ALGORITHM = "HS256"


# ---------- passwords ----------
def hash_password(password: str) -> str:
    # bcrypt only uses the first 72 bytes; pre-hash so long passwords stay meaningful.
    digest = base64.b64encode(hashlib.sha256(password.encode()).digest())
    return bcrypt.hashpw(digest, bcrypt.gensalt(rounds=12)).decode()


def verify_password(password: str, password_hash: str) -> bool:
    digest = base64.b64encode(hashlib.sha256(password.encode()).digest())
    try:
        return bcrypt.checkpw(digest, password_hash.encode())
    except ValueError:
        return False


# ---------- JWT ----------
def create_access_token(user_id: int) -> tuple[str, int]:
    settings = get_settings()
    expires_in = settings.access_token_expire_minutes * 60
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "iat": now,
        "exp": now + timedelta(seconds=expires_in),
        "jti": uuid.uuid4().hex,
        "type": "access",
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM), expires_in


def decode_access_token(token: str) -> dict:
    """Raises jwt.PyJWTError on invalid/expired tokens."""
    payload = jwt.decode(token, get_settings().secret_key, algorithms=[ALGORITHM])
    if payload.get("type") != "access" or "sub" not in payload:
        raise jwt.InvalidTokenError("Wrong token type")
    return payload


# ---------- registration OTP ----------
def hash_otp(jti: str, email: str, otp: str) -> str:
    msg = f"{jti}:{email.lower().strip()}:{otp.strip()}".encode()
    return hmac.new(get_settings().secret_key.encode(), msg, hashlib.sha256).hexdigest()


def verify_otp_hash(jti: str, email: str, otp: str, expected_hash: str) -> bool:
    computed = hash_otp(jti, email, otp)
    return hmac.compare_digest(computed, expected_hash)


def create_otp_token(jti: str, email: str, otp_hash: str, expires_minutes: int) -> tuple[str, datetime]:
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=expires_minutes)
    payload = {
        "type": "reg_otp",
        "jti": jti,
        "email": email.lower().strip(),
        "otp_hash": otp_hash,
        "iat": now,
        "exp": expires_at,
    }
    token = jwt.encode(payload, get_settings().secret_key, algorithm=ALGORITHM)
    return token, expires_at


def decode_otp_token(token: str) -> dict:
    """Raises jwt.PyJWTError on invalid/expired OTP challenge tokens."""
    payload = jwt.decode(token, get_settings().secret_key, algorithms=[ALGORITHM])
    if payload.get("type") != "reg_otp":
        raise jwt.InvalidTokenError("Wrong token type")
    for key in ("jti", "email", "otp_hash"):
        if not payload.get(key):
            raise jwt.InvalidTokenError(f"Missing OTP token field: {key}")
    return payload


# ---------- token encryption ----------
def _fernet() -> Fernet:
    settings = get_settings()
    key = settings.encryption_key.strip()
    if not key:
        key = base64.urlsafe_b64encode(hashlib.sha256(settings.secret_key.encode()).digest()).decode()
    return Fernet(key.encode())


def encrypt_secret(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt_secret(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return _fernet().decrypt(value.encode()).decode()
    except InvalidToken:
        return None
