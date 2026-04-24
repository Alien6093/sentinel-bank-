"""
auth.py — SENTINEL BANKING JWT Authentication + RBAC
Fixes applied:
  1. passlib[bcrypt] crashes on Python 3.14 (bcrypt>=4.x removed __about__).
     Replaced with direct `bcrypt` library calls (bcrypt.hashpw / bcrypt.checkpw)
     which work correctly on all Python versions including 3.14.
  2. Passwords are hashed at module load time so startup cost is paid once.
  3. Added authenticate_user(), create_access_token(), get_current_user(), LoginRequest.
"""

import bcrypt
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from pydantic import BaseModel

from backend.config import JWT_SECRET_KEY, JWT_ALGORITHM, JWT_EXPIRE_HOURS


# ─── Password hashing (direct bcrypt, no passlib) ─────────────────────────────
def _hash(plain: str) -> bytes:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt())


def _verify(plain: str, hashed: bytes) -> bool:
    try:
        return bcrypt.checkpw(plain.encode(), hashed)
    except Exception:
        return False


# ─── User database (passwords hashed at startup) ──────────────────────────────
USERS: dict = {
    "nodal_officer": {
        "password_hash": _hash("sentinel2024"),
        "role": "NODAL_OFFICER",
        "name": "Rajesh Kumar",
    },
    "analyst_l1": {
        "password_hash": _hash("analyst2024"),
        "role": "L1_ANALYST",
        "name": "Priya Sharma",
    },
    "admin": {
        "password_hash": _hash("admin2024"),
        "role": "ADMIN",
        "name": "Aditya Singh",
    },
}

ROLE_PERMISSIONS = {
    "NODAL_OFFICER": ["view", "approve", "reject", "export", "override"],
    "L1_ANALYST":    ["view", "flag", "comment"],
    "ADMIN":         ["view", "approve", "reject", "export", "override", "configure", "user_manage"],
}


# ─── Pydantic model ────────────────────────────────────────────────────────────
class LoginRequest(BaseModel):
    username: str
    password: str


# ─── Auth helpers ──────────────────────────────────────────────────────────────
def authenticate_user(username: str, password: str) -> Optional[dict]:
    user = USERS.get(username)
    if not user:
        return None
    if not _verify(password, user["password_hash"]):
        return None
    return user


def create_access_token(data: dict) -> str:
    payload = data.copy()
    payload["exp"] = datetime.utcnow() + timedelta(hours=JWT_EXPIRE_HOURS)
    return jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)


# ─── FastAPI dependency ────────────────────────────────────────────────────────
_oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


def get_current_user(token: Optional[str] = Depends(_oauth2_scheme)) -> dict:
    if token is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])
        username: str = payload.get("sub", "")
        role: str = payload.get("role", "")
        if not username:
            raise JWTError("no sub")
        return {"username": username, "role": role}
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")