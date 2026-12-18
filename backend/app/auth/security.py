import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, List, Optional

from dotenv import load_dotenv
from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.models import User

_BACKEND_ENV = Path(__file__).resolve().parents[2] / ".env"
if _BACKEND_ENV.exists():
    load_dotenv(_BACKEND_ENV, override=False)
load_dotenv(override=False)

SECRET_KEY = os.getenv("SECRET_KEY", "nexora-dev-secret-key-change-in-production")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))
IDLE_TIMEOUT_MINUTES = int(os.getenv("IDLE_TIMEOUT_MINUTES", "15"))
IDLE_TIMEOUT_SECONDS = max(60, IDLE_TIMEOUT_MINUTES * 60)

SESSION_COOKIE_NAME = "nexora_session"
IDLE_COOKIE_NAME = "nexora_idle_exp"

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against a bcrypt hash."""
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    return pwd_context.hash(password)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Create a signed JWT access token."""
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def set_session_cookies(response: Response, token: str) -> None:
    """Set HttpOnly browser-session cookie (cleared on browser close) + sliding idle expiry cookie."""
    secure_cookie = os.getenv("COOKIE_SECURE", "false").lower() == "true"
    # Session cookie: no max_age or expires -> cleared when browser session ends
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=secure_cookie,
        path="/",
    )
    refresh_idle_cookie(response)


def refresh_idle_cookie(response: Response) -> None:
    """Reset the sliding idle timeout cookie."""
    secure_cookie = os.getenv("COOKIE_SECURE", "false").lower() == "true"
    response.set_cookie(
        key=IDLE_COOKIE_NAME,
        value="active",
        max_age=IDLE_TIMEOUT_SECONDS,
        httponly=True,
        samesite="lax",
        secure=secure_cookie,
        path="/",
    )


def clear_session_cookies(response: Response) -> None:
    """Clear both session and idle expiry cookies."""
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    response.delete_cookie(key=IDLE_COOKIE_NAME, path="/")


def get_current_user(
    request: Request,
    bearer_token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate via Bearer header or HttpOnly session cookie (enforcing idle timeout cookie)."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    cookie_token = request.cookies.get(SESSION_COOKIE_NAME)
    idle_cookie = request.cookies.get(IDLE_COOKIE_NAME)

    token = bearer_token
    used_cookie = False
    if not token and cookie_token:
        if not idle_cookie:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session expired due to inactivity. Please sign in again.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        token = cookie_token
        used_cookie = True

    if not token:
        raise credentials_exception

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: Optional[str] = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError as exc:
        raise credentials_exception from exc

    user = db.query(User).filter(User.id == int(user_id)).first()
    if user is None:
        raise credentials_exception

    # Attach token flag on request state if needed
    request.state.used_cookie = used_cookie
    return user


def require_role(allowed_roles: List[str]) -> Callable:
    """Dependency factory enforcing that the authenticated user has an allowed role."""
    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required role: {', '.join(allowed_roles)}",
            )
        return current_user

    return role_checker
