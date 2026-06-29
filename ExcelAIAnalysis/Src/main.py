"""
Delivery Dashboard API v3
New endpoints vs v2:
  POST /api/auth/login          — username + password → session_id
  POST /api/auth/logout         — invalidate session
  GET  /api/auth/me             — current user info
  GET  /api/db/status           — DB connection + data status
  POST /api/upload              — upload Excel (upserts to DB + loads in-memory)
  GET  /api/upload/status       — check if in-memory data is loaded
  GET  /api/dashboard           — full dashboard JSON (from memory or DB)
  POST /api/dashboard-command   — AI command (requires session)
  GET  /api/ppt/{account}       — download PPT (requires session)
  GET  /api/ppt/{account}/{port}— download PPT for portfolio (requires session)
  POST /api/chat                — free-form data chat (requires session)
  GET  /health

All endpoints except /api/auth/login and /health require X-Session-Id header.
"""
from __future__ import annotations

import io
import os
from typing import Optional

import pandas as pd
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

load_dotenv()

from Src.data_builder import build_dashboard_data, get_raw_sheets
from Src.ai_engine    import run_dashboard_command, run_data_chat
from Src.ppt_builder  import generate_pptx
from Src.database import init_pool, is_connected, db_has_data, \
                         load_dashboard_from_db, upsert_from_excel

try:
    from Src.database import build_sheets_from_db
except ImportError:
    def build_sheets_from_db(): return {}

try:
    from Src.database import get_connection_info
except ImportError:
    def get_connection_info(): return {
        "host": "localhost", "port": "5432",
        "db": "deliveryos", "user": "postgres", "has_password": False
    }
from Src.auth         import login, logout, get_session, require_session

app = FastAPI(title="Delivery Dashboard API", version="3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)

# ── Startup ───────────────────────────────────────────────────────────────────

@app.on_event("startup")
async def startup():
    try:
        init_pool()
    except Exception as e:
        print(f"[WARN] DB pool init failed: {e} — DB features will be unavailable")


# ── In-memory state ───────────────────────────────────────────────────────────

_FILE_BYTES:     Optional[bytes]              = None
_DASHBOARD_DATA: dict                         = {}
_RAW_SHEETS:     dict[str, pd.DataFrame]      = {}


def _require_data():
    if not _DASHBOARD_DATA:
        raise HTTPException(400, "No data loaded. Upload Excel or load from DB first.")


# ── Request / response models ─────────────────────────────────────────────────

class LoginRequest(BaseModel):
    username: str
    password: str

class DashboardCommandRequest(BaseModel):
    message:   str
    account:   str
    portfolio: str
    layout:    list[str] = ["velocity", "defects", "remarks", "rag"]

class ChatRequest(BaseModel):
    message: str


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# Auth endpoints — no session required
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

@app.post("/api/auth/login")
async def auth_login(req: LoginRequest, x_forwarded_for: str = Header(default="")):
    sess = login(req.username, req.password, ip=x_forwarded_for)
    if not sess:
        raise HTTPException(401, "Invalid username or password")
    return sess


@app.post("/api/auth/logout")
async def auth_logout(x_session_id: str = Header(default="")):
    if x_session_id:
        logout(x_session_id)
    return {"status": "ok"}


@app.get("/api/auth/me")
async def auth_me(sess: dict = Depends(require_session)):
    return {
        "user_id":   sess["user_id"],
        "username":  sess["username"],
        "full_name": sess["full_name"],
        "role":      sess["role"],
    }


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# DB status
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

@app.get("/api/db/status")
async def db_status(sess: dict = Depends(require_session)):
    info      = get_connection_info()
    connected = is_connected()
    has_data  = db_has_data() if connected else False
    return {
        "connected":   connected,
        "has_data":    has_data,
        "host":        info["host"],
        "port":        info["port"],
        "db":          info["db"],
        "user":        info["user"],
        "has_password": info["has_password"],
    }


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# Upload (Excel → DB + memory)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

@app.post("/api/upload")
async def upload_file(
    file: UploadFile = File(...),
    sess: dict = Depends(require_session),
):
    global _FILE_BYTES, _DASHBOARD_DATA, _RAW_SHEETS
    if not (file.filename or "").endswith((".xlsx", ".xls")):
        raise HTTPException(400, "Only .xlsx / .xls files are supported")

    contents = await file.read()
    try:
        # Parse in memory
        _DASHBOARD_DATA = build_dashboard_data(contents)
        _RAW_SHEETS     = get_raw_sheets(contents)
        _FILE_BYTES     = contents

        # Upsert to DB (best-effort — don't fail if DB is down)
        rows = 0
        try:
            rows = upsert_from_excel(contents, sess["user_id"], file.filename or "upload.xlsx")
        except Exception as e:
            print(f"[WARN] DB upsert failed: {e}")

    except Exception as e:
        raise HTTPException(422, f"Could not parse Excel file: {e}")

    return {
        "status":     "ok",
        "accounts":   list(_DASHBOARD_DATA.keys()),
        "portfolios": {a: list(p.keys()) for a, p in _DASHBOARD_DATA.items()},
        "periods":    12,
        "db_rows":    rows,
    }


@app.get("/api/upload/status")
async def upload_status(sess: dict = Depends(require_session)):
    if not _DASHBOARD_DATA:
        return {"loaded": False}
    return {
        "loaded":     True,
        "accounts":   list(_DASHBOARD_DATA.keys()),
        "portfolios": {a: list(p.keys()) for a, p in _DASHBOARD_DATA.items()},
    }


# ── Load from DB into memory ──────────────────────────────────────────────────

@app.post("/api/db/load")
async def load_from_db(sess: dict = Depends(require_session)):
    """Load dashboard data from PostgreSQL into memory (skips file upload)."""
    global _DASHBOARD_DATA, _RAW_SHEETS
    if not is_connected():
        raise HTTPException(503, "Database is not connected")
    if not db_has_data():
        raise HTTPException(404, "No data in database. Upload an Excel file first.")
    try:
        _DASHBOARD_DATA = load_dashboard_from_db()
        # Build Excel-compatible sheets for AI chat engine
        _RAW_SHEETS = build_sheets_from_db()
    except Exception as e:
        raise HTTPException(500, f"Failed to load from DB: {e}")

    return {
        "status":     "ok",
        "source":     "database",
        "accounts":   list(_DASHBOARD_DATA.keys()),
        "portfolios": {a: list(p.keys()) for a, p in _DASHBOARD_DATA.items()},
    }


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# Dashboard data
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

@app.get("/api/dashboard")
async def get_dashboard(sess: dict = Depends(require_session)):
    _require_data()
    return _DASHBOARD_DATA


# ── AI dashboard command ──────────────────────────────────────────────────────

@app.post("/api/dashboard-command")
async def dashboard_command(
    req: DashboardCommandRequest,
    sess: dict = Depends(require_session),
):
    _require_data()
    result = run_dashboard_command(
        message        = req.message,
        account        = req.account,
        portfolio      = req.portfolio,
        layout         = req.layout,
        dashboard_data = _DASHBOARD_DATA,
    )
    if result.get("action") == "generate_ppt":
        scope = result.get("scope", "current")
        acc   = req.account   if scope == "current" else None
        port  = req.portfolio if scope == "current" else None
        try:
            pptx_bytes = generate_pptx(_DASHBOARD_DATA, acc, port)
            fname = (
                f"delivery_{req.account}_{req.portfolio}.pptx"
                if scope == "current"
                else "delivery_all.pptx"
            )
            result["pptx_base64"]  = _b64(pptx_bytes)
            result["pptx_filename"] = fname
        except Exception as e:
            result["ppt_error"] = str(e)
    return result


# ── PPT download ──────────────────────────────────────────────────────────────

@app.get("/api/ppt/{account}")
def download_ppt_account(account: str, sess: dict = Depends(require_session)):
    _require_data()
    if account not in _DASHBOARD_DATA:
        raise HTTPException(404, f"Account '{account}' not found")
    pptx_bytes = generate_pptx(_DASHBOARD_DATA, account=account)
    return StreamingResponse(
        io.BytesIO(pptx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": f"attachment; filename=delivery_{account}.pptx"},
    )


@app.get("/api/ppt/{account}/{portfolio}")
def download_ppt_portfolio(account: str, portfolio: str, sess: dict = Depends(require_session)):
    _require_data()
    pptx_bytes = generate_pptx(_DASHBOARD_DATA, account=account, portfolio=portfolio)
    return StreamingResponse(
        io.BytesIO(pptx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": f"attachment; filename=delivery_{account}_{portfolio}.pptx"},
    )


# ── Data chat ─────────────────────────────────────────────────────────────────

@app.post("/api/chat")
async def data_chat(req: ChatRequest, sess: dict = Depends(require_session)):
    _require_data()
    if not req.message.strip():
        raise HTTPException(400, "Message cannot be empty")
    result = run_data_chat(req.message, _RAW_SHEETS)
    return result


# ── Health ────────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    return {
        "status":      "ok",
        "data_loaded": bool(_DASHBOARD_DATA),
        "db_connected": is_connected(),
        "accounts":    list(_DASHBOARD_DATA.keys()),
    }


@app.get("/api/debug/sheets")
async def debug_sheets(sess: dict = Depends(require_session)):
    """Shows row counts and columns in _RAW_SHEETS — diagnoses chat query issues."""
    PID = "DeliveryStatusPortfolioProjectMasterId"
    info = {}
    for name, df in _RAW_SHEETS.items():
        short = name.replace("DeliveryStatus", "")
        info[short] = {
            "rows":       len(df),
            "columns":    df.columns.tolist() if not df.empty else [],
            "pid_values": sorted(df[PID].unique().tolist())
                          if not df.empty and PID in df.columns else [],
        }
    return {"sheets": info, "source": "db" if not _FILE_BYTES else "excel"}

def _b64(data: bytes) -> str:
    import base64
    return base64.b64encode(data).decode()