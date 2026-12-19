"""Authentication endpoints: register, login, demo access, profile with rate limiting."""
from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import User
from ..schemas.user import DemoLoginOut, TokenOut, UserLogin, UserOut, UserRegister, UserUpdate
from ..security import create_access_token, get_current_user, hash_password, verify_password
from ..seed import ensure_demo
from ..utils.validators import clean_text

router = APIRouter(prefix="/api/auth", tags=["auth"])

_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def _check_rate_limit(request: Request) -> None:
    if not settings.rate_limit_enabled:
        return
    client_ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    bucket = _RATE_BUCKETS[f"{client_ip}:{request.url.path}"]
    while bucket and now - bucket[0] > 60.0:
        bucket.popleft()
    if len(bucket) >= settings.auth_rate_limit_per_minute:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authentication attempts. Please wait a minute and try again.",
        )
    bucket.append(now)


def _token_response(user: User) -> TokenOut:
    return TokenOut(access_token=create_access_token(user.id), user=UserOut.model_validate(user))


@router.post("/register", status_code=status.HTTP_201_CREATED, response_model=TokenOut)
def register(payload: UserRegister, request: Request, db: Session = Depends(get_db)) -> TokenOut:
    _check_rate_limit(request)
    email = payload.email.lower()
    if db.scalar(select(User).where(User.email == email)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")
    user = User(
        name=clean_text(payload.name, 120),
        email=email,
        organisation=clean_text(payload.organisation, 160),
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _token_response(user)


@router.post("/login", response_model=TokenOut)
def login(payload: UserLogin, request: Request, db: Session = Depends(get_db)) -> TokenOut:
    _check_rate_limit(request)
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password")
    return _token_response(user)


@router.post("/demo", response_model=DemoLoginOut)
def demo_login(request: Request, db: Session = Depends(get_db)) -> DemoLoginOut:
    """Issue a session for the fictional demo account and ensure the TECHFEST 2027 data exists."""
    _check_rate_limit(request)
    user, _ = ensure_demo(db)
    token = _token_response(user)
    return DemoLoginOut(access_token=token.access_token, user=token.user, demo_password_hint="")


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(user)


@router.patch("/me", response_model=UserOut)
def update_me(payload: UserUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserOut:
    if payload.name is not None:
        user.name = clean_text(payload.name, 120)
    if payload.organisation is not None:
        user.organisation = clean_text(payload.organisation, 160)
    if payload.new_password:
        if not payload.current_password or not verify_password(payload.current_password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Current password is required and must be correct to set a new password",
            )
        user.password_hash = hash_password(payload.new_password)
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.post("/logout")
def logout(user: User = Depends(get_current_user)) -> dict[str, str]:
    # Tokens are stateless. The client discards its token; this endpoint confirms the action.
    return {"message": f"Signed out {user.name}"}
