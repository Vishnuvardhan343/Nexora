import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth.security import (
    IDLE_TIMEOUT_SECONDS,
    clear_session_cookies,
    create_access_token,
    get_current_user,
    get_password_hash,
    refresh_idle_cookie,
    set_session_cookies,
    verify_password,
)
from app.database import get_db
from app.models.faculty_models import AuditLog
from app.models.models import PasswordResetToken, User
from app.schemas.schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    ResetPasswordTokenRequest,
    SetupCredentialsRequest,
    TokenResponse,
    UserOut,
)
from app.services.email_service import send_password_reset_email

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)):
    """Authenticate user, set HttpOnly session cookie + idle expiry cookie, and return user info."""
    identifier = payload.identifier.strip()
    user = (
        db.query(User)
        .filter(or_(User.email == identifier.lower(), User.college_id == identifier))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid college email/ID or password. Contact your administrator if you need access.",
        )

    if (getattr(user, "status", "Active") or "Active").strip().lower() != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Contact your institution administrator.",
        )

    user.last_login = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)

    token = create_access_token({"sub": str(user.id), "role": user.role})
    set_session_cookies(response, token)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def get_me(response: Response, current_user: User = Depends(get_current_user)):
    """Return current authenticated user and refresh the sliding idle cookie."""
    refresh_idle_cookie(response)
    return UserOut.model_validate(current_user)


@router.get("/session-config")
def get_session_config():
    """Return configured idle timeout duration in seconds for client countdown synchronization."""
    return {"idle_timeout_seconds": IDLE_TIMEOUT_SECONDS}


@router.post("/heartbeat")
def session_heartbeat(response: Response, current_user: User = Depends(get_current_user)):
    """Slide the idle timeout cookie forward on user activity."""
    refresh_idle_cookie(response)
    return {"status": "active", "user_id": current_user.id, "idle_timeout_seconds": IDLE_TIMEOUT_SECONDS}


@router.post("/logout")
def logout(response: Response, request: Request):
    """Clear HttpOnly session and idle timeout cookies."""
    clear_session_cookies(response)
    return {"status": "logged_out"}


@router.post("/setup-credentials", response_model=UserOut)
def setup_credentials(
    payload: SetupCredentialsRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Allow first-login users (e.g. University Head, HOD, Faculty, Student) to set their own credentials."""
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current temporary password is incorrect.",
        )

    if payload.new_email:
        new_email = payload.new_email.strip().lower()
        if new_email != current_user.email:
            if "@" not in new_email:
                raise HTTPException(status_code=400, detail="Invalid email format.")
            existing = db.query(User).filter(User.email == new_email, User.id != current_user.id).first()
            if existing:
                raise HTTPException(status_code=400, detail="Email is already in use by another account.")
            current_user.email = new_email

    current_user.password_hash = get_password_hash(payload.new_password)
    current_user.must_change_password = False

    db.add(
        AuditLog(
            user_id=current_user.id,
            role=current_user.role,
            action="Completed First-Login Credential Setup",
            entity_type="user",
            entity_id=current_user.id,
        )
    )
    db.commit()
    db.refresh(current_user)
    refresh_idle_cookie(response)
    return UserOut.model_validate(current_user)


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Send a time-limited password reset link to the user's registered email."""
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    generic_msg = "If an account with that email exists, a password reset link has been sent."

    if not user:
        return {"message": generic_msg}
    if (getattr(user, "status", "Active") or "Active").strip().lower() != "active":
        return {"message": generic_msg}

    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used.is_(False),
    ).update({"used": True}, synchronize_session=False)

    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)

    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=expires_at,
            used=False,
        )
    )
    db.commit()

    frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    reset_link = f"{frontend_url}/reset-password?token={raw_token}"

    try:
        send_password_reset_email(user.email, user.full_name, reset_link)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Unable to send reset email: {exc}",
        ) from exc

    return {"message": generic_msg}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordTokenRequest, db: Session = Depends(get_db)):
    """Reset a user's password using a valid one-time email token."""
    token_hash = hashlib.sha256(payload.token.strip().encode("utf-8")).hexdigest()
    record = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == token_hash).first()

    if not record or record.used:
        raise HTTPException(status_code=400, detail="Invalid or already used password reset link.")

    expires_at = record.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="This password reset link has expired. Please request a new one.")

    user = db.query(User).filter(User.id == record.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User account not found.")

    user.password_hash = get_password_hash(payload.new_password)
    user.must_change_password = False
    record.used = True

    db.add(
        AuditLog(
            user_id=user.id,
            role=user.role,
            action="Reset Password via Email Link",
            entity_type="user",
            entity_id=user.id,
        )
    )
    db.commit()
    return {"message": "Password has been reset successfully. You can now sign in with your new password."}
