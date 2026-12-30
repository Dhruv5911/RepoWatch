"""Authentication and GitHub token management endpoints."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.authentication.dependencies import get_current_user, get_token_payload, revoke
from app.authentication.security import encrypt_secret
from app.authentication.service import (
    authenticate,
    register_user,
    request_registration_otp,
    token_response,
    user_out,
    verify_registration_otp_and_register,
)
from app.core.config import get_settings
from app.core.rate_limit import auth_limiter
from app.database.models import User
from app.database.session import get_db
from app.github.client import GitHubClient
from app.schemas import (
    GeminiKeyRequest,
    GitHubTokenRequest,
    LoginRequest,
    RegisterOTPResponse,
    RegisterRequest,
    TokenResponse,
    UserOut,
    VerifyRegisterOTPRequest,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register/request-otp", response_model=RegisterOTPResponse,
             dependencies=[Depends(auth_limiter)])
def register_request_otp(body: RegisterRequest, db: Session = Depends(get_db)):
    return request_registration_otp(db, body.name, body.email, body.password)


@router.post("/register/verify-otp", response_model=TokenResponse, status_code=status.HTTP_201_CREATED,
             dependencies=[Depends(auth_limiter)])
def register_verify_otp(body: VerifyRegisterOTPRequest, db: Session = Depends(get_db)):
    user = verify_registration_otp_and_register(
        db, body.name, body.email, body.password, body.otp, body.otp_token
    )
    return token_response(user)


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED,
             dependencies=[Depends(auth_limiter)])
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    settings = get_settings()
    if settings.require_email_otp:
        if body.otp and body.otp_token:
            user = verify_registration_otp_and_register(
                db, body.name, body.email, body.password, body.otp, body.otp_token
            )
            return token_response(user)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email OTP verification is required to create an account. Request a verification code first.",
        )
    user = register_user(db, body.name, body.email, body.password)
    return token_response(user)


@router.post("/login", response_model=TokenResponse, dependencies=[Depends(auth_limiter)])
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = authenticate(db, body.email, body.password)
    return token_response(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(payload: dict = Depends(get_token_payload), db: Session = Depends(get_db)):
    revoke(db, payload)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user_out(user)


@router.put("/github-token", response_model=UserOut, dependencies=[Depends(auth_limiter)])
def set_github_token(
    body: GitHubTokenRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    token = body.token.strip()
    with GitHubClient(token=token, use_server_fallback=False) as gh:
        login_name = gh.validate_token()
    if not login_name:
        raise HTTPException(status_code=400, detail="Could not verify GitHub token")
    user.github_token_encrypted = encrypt_secret(token)
    db.commit()
    db.refresh(user)
    return user_out(user)


@router.delete("/github-token", response_model=UserOut)
def delete_github_token(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.github_token_encrypted = None
    db.commit()
    db.refresh(user)
    return user_out(user)


@router.put("/gemini-key", response_model=UserOut, dependencies=[Depends(auth_limiter)])
def set_gemini_key(
    body: GeminiKeyRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.agents.llm import validate_api_key

    key = body.key.strip()
    if any(c.isspace() for c in key):
        raise HTTPException(status_code=422, detail="API key cannot contain whitespace")
    try:
        validate_api_key(key)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Gemini rejected this API key: {str(exc)[:180]}")
    user.gemini_key_encrypted = encrypt_secret(key)
    db.commit()
    db.refresh(user)
    return user_out(user)


@router.delete("/gemini-key", response_model=UserOut)
def delete_gemini_key(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.gemini_key_encrypted = None
    db.commit()
    db.refresh(user)
    return user_out(user)
