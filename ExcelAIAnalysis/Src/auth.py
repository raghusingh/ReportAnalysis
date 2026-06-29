"""
Src/auth.py
-----------
Login, session creation/validation, logout.
Uses bcrypt for password hashing and a random hex session token stored in PostgreSQL.
"""
from __future__ import annotations

import os
import secrets
from datetime import datetime, timedelta
from typing import Optional

import bcrypt

from Src.database import query, execute


# Session lifetime (hours)
SESSION_HOURS = int(os.getenv("SESSION_HOURS", "8"))


# ── Password helpers ──────────────────────────────────────────────────────────

def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode(), hashed.encode())
    except Exception:
        return False


# ── Login ─────────────────────────────────────────────────────────────────────

def login(username: str, password: str,
          ip: Optional[str] = None,
          user_agent: Optional[str] = None) -> Optional[dict]:
    """
    Verify credentials, create session, return session dict or None.

    Returns:
        {
          session_id, user_id, username, full_name, role, expires_at
        }
    """
    rows = query(
        "SELECT id, username, password_hash, full_name, role, is_active "
        "FROM users WHERE username = %s",
        (username,)
    )
    if not rows:
        return None

    user = rows[0]
    if not user["is_active"]:
        return None
    if not verify_password(password, user["password_hash"]):
        return None

    # Create session
    session_id = secrets.token_hex(32)
    expires_at = datetime.utcnow() + timedelta(hours=SESSION_HOURS)

    execute(
        """
        INSERT INTO sessions (session_id, user_id, created_at, expires_at, ip_address, user_agent)
        VALUES (%s, %s, NOW(), %s, %s, %s)
        """,
        (session_id, user["id"], expires_at, ip, user_agent)
    )

    return {
        "session_id": session_id,
        "user_id":    user["id"],
        "username":   user["username"],
        "full_name":  user["full_name"],
        "role":       user["role"],
        "expires_at": expires_at.isoformat(),
    }


# ── Session validation ────────────────────────────────────────────────────────

def get_session(session_id: str) -> Optional[dict]:
    """
    Return session+user info if session is valid and not expired, else None.
    """
    if not session_id:
        return None

    rows = query(
        """
        SELECT s.session_id, s.user_id, s.expires_at,
               u.username, u.full_name, u.role, u.is_active
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.session_id = %s AND s.expires_at > NOW()
        """,
        (session_id,)
    )
    if not rows:
        return None

    sess = rows[0]
    if not sess["is_active"]:
        return None

    return sess


# ── Logout ────────────────────────────────────────────────────────────────────

def logout(session_id: str) -> None:
    execute("DELETE FROM sessions WHERE session_id = %s", (session_id,))


# ── FastAPI dependency ────────────────────────────────────────────────────────

from fastapi import Header, HTTPException, status


async def require_session(x_session_id: str = Header(default="")) -> dict:
    """
    FastAPI dependency — validates the X-Session-Id header.
    Raises 401 if missing or invalid.
    """
    sess = get_session(x_session_id)
    if not sess:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session. Please log in again.",
        )
    return sess