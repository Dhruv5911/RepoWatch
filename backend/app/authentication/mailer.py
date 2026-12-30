"""Email delivery helper for registration OTP codes.

Supports:
1. Resend HTTP API (RESEND_API_KEY) — recommended for serverless deployments.
2. Standard SMTP (SMTP_HOST + SMTP_USER + SMTP_PASSWORD, e.g. Gmail App Password).
3. Zero-setup preview fallback (when OTP_ALLOW_DEV_PREVIEW=true and neither provider is configured).
"""
from email.message import EmailMessage
import html
import smtplib

from fastapi import HTTPException, status
import httpx

from app.core.config import get_settings
from app.core.logging import get_logger

log = get_logger(__name__)


def _build_email_bodies(name: str, otp: str, expires_minutes: int) -> tuple[str, str, str]:
    safe_name = html.escape(name.strip() or "there")
    subject = f"{otp} is your RepoWatch verification code"
    text_body = (
        f"Hi {name.strip() or 'there'},\n\n"
        f"Your RepoWatch verification code is: {otp}\n\n"
        f"This code expires in {expires_minutes} minutes. "
        f"If you did not request this account, you can safely ignore this email.\n"
    )
    html_body = (
        '<div style="background:#020202;color:#f5f5f7;font-family:Inter,Arial,sans-serif;padding:32px;">'
        '<div style="max-width:460px;margin:0 auto;background:#0a0a0c;border:1px solid rgba(255,255,255,0.1);'
        'border-radius:16px;padding:28px;">'
        '<div style="font-size:15px;font-weight:600;color:#f5bb6c;letter-spacing:0.02em;">RepoWatch</div>'
        '<h1 style="font-size:20px;font-weight:600;margin:12px 0 8px;">Verify your email</h1>'
        f'<p style="font-size:14px;line-height:1.6;color:#a1a1aa;margin:0 0 20px;">'
        f'Hi {safe_name}, enter this 6-digit code to finish creating your RepoWatch account:</p>'
        '<div style="background:#141418;border:1px solid rgba(245,187,108,0.35);border-radius:12px;'
        'padding:16px;text-align:center;font-family:\'JetBrains Mono\',monospace;font-size:30px;'
        f'font-weight:600;letter-spacing:0.32em;color:#f5bb6c;">{otp}</div>'
        f'<p style="font-size:12.5px;color:#71717a;margin:18px 0 0;line-height:1.5;">'
        f'This code expires in {expires_minutes} minutes. If you didn’t request this, ignore this email.</p>'
        '</div></div>'
    )
    return subject, text_body, html_body


def send_registration_otp(
    to_email: str, name: str, otp: str, expires_minutes: int
) -> tuple[str, str | None]:
    """Send a 6-digit OTP code. Returns (delivery_mode, dev_otp)."""
    settings = get_settings()
    subject, text_body, html_body = _build_email_bodies(name, otp, expires_minutes)
    sender = settings.email_from.strip() or "RepoWatch <noreply@repowatch.dev>"

    resend_key = settings.resend_api_key.strip()
    if resend_key:
        try:
            resp = httpx.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {resend_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": sender,
                    "to": [to_email],
                    "subject": subject,
                    "text": text_body,
                    "html": html_body,
                },
                timeout=15.0,
            )
            if resp.status_code >= 400:
                log.error("Resend email delivery failed (%s): %s", resp.status_code, resp.text[:200])
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Failed to send verification email",
                )
        except HTTPException:
            raise
        except Exception as exc:
            log.exception("Resend request error: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to send verification email",
            )
        return "email", None

    smtp_host = settings.smtp_host.strip()
    smtp_user = settings.smtp_user.strip()
    smtp_password = settings.smtp_password.strip()
    if smtp_host and smtp_user and smtp_password:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = sender
        msg["To"] = to_email
        msg.set_content(text_body)
        msg.add_alternative(html_body, subtype="html")
        try:
            if settings.smtp_port == 465:
                with smtplib.SMTP_SSL(smtp_host, settings.smtp_port, timeout=15) as server:
                    server.login(smtp_user, smtp_password)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(smtp_host, settings.smtp_port, timeout=15) as server:
                    if settings.smtp_use_tls:
                        server.starttls()
                    server.login(smtp_user, smtp_password)
                    server.send_message(msg)
        except Exception as exc:
            log.exception("SMTP email delivery error: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to send verification email",
            )
        return "email", None

    if settings.otp_allow_dev_preview:
        log.warning("Email provider not configured; returning registration OTP in preview mode for %s", to_email)
        return "preview", otp

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Email verification service is not configured",
    )
