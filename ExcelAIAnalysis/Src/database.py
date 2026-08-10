"""
Src/database.py
---------------
PostgreSQL connection pool and query helpers.
Uses psycopg2 with a simple connection pool.

Install:  pip install psycopg2-binary
Env vars: POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD
"""
from __future__ import annotations
import os
import contextlib
from typing import Any, Optional

# Load .env before anything else so os.getenv() picks up the values
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

import psycopg2
from psycopg2 import pool
from psycopg2.extras import RealDictCursor


# ── Connection pool ───────────────────────────────────────────────────────────

_pool: Optional[pool.ThreadedConnectionPool] = None


def _dsn() -> str:
    return (
        f"host={os.getenv('POSTGRES_HOST','localhost')} "
        f"port={os.getenv('POSTGRES_PORT','5432')} "
        f"dbname={os.getenv('POSTGRES_DB','deliveryos')} "
        f"user={os.getenv('POSTGRES_USER','postgres')} "
        f"password={os.getenv('POSTGRES_PASSWORD','postgres')}"
    )


def init_pool() -> None:
    global _pool
    if _pool is None:
        _pool = pool.ThreadedConnectionPool(1, 10, dsn=_dsn())


def get_pool() -> pool.ThreadedConnectionPool:
    if _pool is None:
        init_pool()
    return _pool  # type: ignore


@contextlib.contextmanager
def get_conn():
    p = get_pool()
    conn = p.getconn()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        p.putconn(conn)


def query(sql: str, params: tuple = ()) -> list[dict]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, params)
            return [dict(r) for r in cur.fetchall()]


def execute(sql: str, params: tuple = ()) -> int:
    """Execute a DML statement, return rowcount."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            return cur.rowcount


def executemany(sql: str, params_list: list[tuple]) -> int:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.executemany(sql, params_list)
            return cur.rowcount


def is_connected() -> bool:
    try:
        query("SELECT 1")
        return True
    except Exception as e:
        print(f"[DB] Connection check failed: {e}")
        return False


def get_connection_info() -> dict:
    """Return connection details for debugging (no password)."""
    return {
        "host":   os.getenv("POSTGRES_HOST", "localhost"),
        "port":   os.getenv("POSTGRES_PORT", "5432"),
        "db":     os.getenv("POSTGRES_DB",   "deliveryos"),
        "user":   os.getenv("POSTGRES_USER", "postgres"),
        "has_password": bool(os.getenv("POSTGRES_PASSWORD")),
    }


# ── DB-specific data queries ──────────────────────────────────────────────────

def db_has_data() -> bool:
    """True if the DB already has delivery data loaded."""
    try:
        rows = query("SELECT COUNT(*) AS cnt FROM delivery_dashboard")
        return rows[0]["cnt"] > 0
    except Exception:
        return False


def load_dashboard_from_db() -> dict:
    """
    Build the same dashboard data structure as data_builder.build_dashboard_data()
    but reading from PostgreSQL instead of an Excel file.
    """
    from Src.data_builder import PROJECT_META, PERIOD_ORDER, PERIOD_LABEL

    # Build account → portfolio → [pids] index
    acc_port_map: dict[str, dict[str, list[int]]] = {}
    for pid, meta in PROJECT_META.items():
        acc_port_map \
            .setdefault(meta["account"], {}) \
            .setdefault(meta["portfolio"], []) \
            .append(pid)

    # Fetch all rows once
    team_rows  = query("SELECT * FROM delivery_team_count ORDER BY period")
    dash_rows  = query("SELECT * FROM delivery_dashboard ORDER BY period")
    dev_rows   = query("SELECT * FROM delivery_development ORDER BY period")
    qual_rows  = query("SELECT * FROM delivery_quality ORDER BY period")

    def latest_period_row(rows, pid):
        for p in reversed(PERIOD_ORDER):
            for r in rows:
                if r["project_id"] == pid and r["period"] == p:
                    return r
        return None

    result: dict = {}

    for acc, portfolios in acc_port_map.items():
        result[acc] = {}

        for port, pids in portfolios.items():
            # Team
            t_rows = [r for r in team_rows if r["project_id"] in pids]
            row = None
            for p in reversed(PERIOD_ORDER):
                for r in t_rows:
                    if r["period"] == p:
                        row = r; break
                if row: break
            onsite   = sum(r["onsite"]   for r in t_rows if r["period"] == (row["period"] if row else None)) if row else 0
            offshore = sum(r["offshore"] for r in t_rows if r["period"] == (row["period"] if row else None)) if row else 0
            total_hc = sum(r["total"]    for r in t_rows if r["period"] == (row["period"] if row else None)) if row else 0

            # Velocity trend
            d_rows = [r for r in dev_rows if r["project_id"] in pids]
            vel_trend = []
            for p in PERIOD_ORDER:
                vals = [float(r["sprint_velocity"]) for r in d_rows
                        if r["period"] == p and r["sprint_velocity"] is not None]
                if vals:
                    vel_trend.append({"period": PERIOD_LABEL[p], "v": round(sum(vals)/len(vals),1)})

            # Per-project velocity
            vel_by_project = []
            for pid in pids:
                proj_trend = []
                for p in PERIOD_ORDER:
                    vals = [float(r["sprint_velocity"]) for r in dev_rows
                            if r["project_id"] == pid and r["period"] == p
                            and r["sprint_velocity"] is not None]
                    if vals:
                        proj_trend.append({"period": PERIOD_LABEL[p], "v": round(vals[0],1)})
                if proj_trend:
                    vel_by_project.append({"name": PROJECT_META[pid]["name"], "trend": proj_trend})

            # Defect trend
            q_rows = [r for r in qual_rows if r["project_id"] in pids]
            def_trend = []
            for p in PERIOD_ORDER:
                sub = [r for r in q_rows if r["period"] == p]
                logged = sum(r["total_logged_defects"] or 0 for r in sub)
                if sub and logged > 0:
                    def_trend.append({
                        "period": PERIOD_LABEL[p],
                        "logged": logged,
                        "closed": sum(r["total_closed_defects"] or 0 for r in sub),
                        "prod":   sum(r["total_production_defects"] or 0 for r in sub),
                    })

            all_v = [x["v"] for x in vel_trend]
            avg_velocity = round(sum(all_v)/len(all_v),1) if all_v else None

            # Sub-project RAG
            sub_rag = []
            for pid in pids:
                latest = None
                for p in reversed(PERIOD_ORDER):
                    for r in dash_rows:
                        if r["project_id"] == pid and r["period"] == p:
                            latest = r; break
                    if latest: break
                if not latest: continue

                remark = latest.get("remarks") or ""
                t_sub  = [r for r in team_rows if r["project_id"] == pid]
                sub_row = None
                for p in reversed(PERIOD_ORDER):
                    for r in t_sub:
                        if r["period"] == p: sub_row = r; break
                    if sub_row: break

                d_sub = [r for r in dev_rows if r["project_id"] == pid]
                vels  = [float(r["sprint_velocity"]) for r in d_sub if r["sprint_velocity"] is not None]
                avg_v_val = round(sum(vels)/len(vels),1) if vels else None

                sub_rag.append({
                    "id":     pid,
                    "name":   PROJECT_META[pid]["name"],
                    "ov":     latest.get("status","N/A"),
                    "del":    latest.get("delivery_status","N/A"),
                    "qual":   latest.get("quality_status","N/A"),
                    "fin":    latest.get("financials_status","N/A"),
                    "remark": remark,
                    "on":     sub_row["onsite"]   if sub_row else 0,
                    "off":    sub_row["offshore"]  if sub_row else 0,
                    "tot":    sub_row["total"]     if sub_row else 0,
                    "vel":    avg_v_val,
                })

            # Per-project defect trends
            def_by_project = []
            for pid in pids:
                proj_trend = []
                for p in PERIOD_ORDER:
                    sub = [r for r in qual_rows if r["project_id"] == pid and r["period"] == p]
                    logged = sum(r["total_logged_defects"] or 0 for r in sub)
                    if sub and logged > 0:
                        proj_trend.append({
                            "period": PERIOD_LABEL[p],
                            "logged": logged,
                            "closed": sum(r["total_closed_defects"] or 0 for r in sub),
                            "prod":   sum(r["total_production_defects"] or 0 for r in sub),
                        })
                if proj_trend:
                    def_by_project.append({
                        "name":  PROJECT_META[pid]["name"],
                        "trend": proj_trend,
                    })

            # Team trend
            team_trend = []
            for p in PERIOD_ORDER:
                sub = [r for r in t_rows if r["period"] == p]
                if sub:
                    team_trend.append({
                        "period": PERIOD_LABEL[p],
                        "onsite": sum(r["onsite"] or 0 for r in sub),
                        "offshore": sum(r["offshore"] or 0 for r in sub),
                        "total": sum(r["total"] or 0 for r in sub)
                    })

            result[acc][port] = {
                "onsite":          onsite,
                "offshore":        offshore,
                "total":           total_hc,
                "avg_velocity":    avg_velocity,
                "vel_trend":       vel_trend,
                "vel_by_project":  vel_by_project,
                "def_trend":       def_trend,
                "def_by_project":  def_by_project,
                "sub_rag":         sub_rag,
                "team_trend":      team_trend,
            }

    return result


def upsert_from_excel(file_bytes: bytes, user_id: int, filename: str) -> int:
    """
    Parse the Excel file and upsert all rows into PostgreSQL.
    Returns total rows inserted/updated.
    """
    import io
    import math
    import pandas as pd

    sheets = pd.read_excel(io.BytesIO(file_bytes), sheet_name=None)
    total = 0

    with get_conn() as conn:
        cur = conn.cursor()

        # Team count
        df = sheets.get("DeliveryStatusDeliveryTeamCount", pd.DataFrame())
        for _, r in df.iterrows():
            cur.execute("""
                INSERT INTO delivery_team_count
                  (id,project_id,period,onsite,onsite_flex,offshore,offshore_flex,total,opt,htd,updated_by,updated_on,is_saved)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (id) DO UPDATE SET
                  onsite=EXCLUDED.onsite, offshore=EXCLUDED.offshore,
                  total=EXCLUDED.total, updated_on=EXCLUDED.updated_on
            """, (
                _i(r,'DeliveryStatusDeliveryTeamCountMasterId'),
                _i(r,'DeliveryStatusPortfolioProjectMasterId'),
                r['Period'], _i(r,'Onsite'), _i(r,'OnsiteFlex'),
                _i(r,'Offshore'), _i(r,'OffshoreFlex'), _i(r,'Total'),
                _i(r,'OPT'), _i(r,'HTD'), _i(r,'UpdatedBy'),
                _ts(r,'UpdatedOn'), _i(r,'IsSaved'),
            ))
            total += 1

        # Dashboard master
        df = sheets.get("DeliveryStatusDashboardMaster", pd.DataFrame())
        for _, r in df.iterrows():
            cur.execute("""
                INSERT INTO delivery_dashboard
                  (id,project_id,period,delivery_status,quality_status,financials_status,status,remarks,is_approved,updated_by,updated_on,is_saved)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (id) DO UPDATE SET
                  delivery_status=EXCLUDED.delivery_status,
                  quality_status=EXCLUDED.quality_status,
                  financials_status=EXCLUDED.financials_status,
                  status=EXCLUDED.status, remarks=EXCLUDED.remarks,
                  updated_on=EXCLUDED.updated_on
            """, (
                _i(r,'DeliveryStatusDashboardMasterId'),
                _i(r,'DeliveryStatusPortfolioProjectMasterId'),
                r['Period'], _s(r,'DeliveryStatus'), _s(r,'QualityStatus'),
                _s(r,'FinancialsStatus'), _s(r,'Status'), _s(r,'Remarks'),
                _s(r,'IsApproved'), _i(r,'Updatedby'),
                _ts(r,'UpdatedOn'), _i(r,'Issaved'),
            ))
            total += 1

        # Development
        df = sheets.get("DeliveryStatusDeliveryDevelopme", pd.DataFrame())
        for _, r in df.iterrows():
            cur.execute("""
                INSERT INTO delivery_development
                  (id,project_id,period,release_no,sprint_no,total_stories,total_completed_stories,sprint_velocity,updated_by,updated_on,is_submitted)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (id) DO UPDATE SET
                  sprint_velocity=EXCLUDED.sprint_velocity,
                  total_stories=EXCLUDED.total_stories,
                  total_completed_stories=EXCLUDED.total_completed_stories,
                  updated_on=EXCLUDED.updated_on
            """, (
                _i(r,'DeliveryStatusDeliveryDevelopmentMasterId'),
                _i(r,'DeliveryStatusPortfolioProjectMasterId'),
                r['Period'], _s(r,'ReleaseNo'), _s(r,'SprintNo'),
                _i(r,'TotalStories'), _i(r,'TotalCompletedStories'),
                _f(r,'SprintVelocity'), _i(r,'UpdatedBy'),
                _ts(r,'UpdatedOn'), _i(r,'IsSubmitted'),
            ))
            total += 1

        # Automation
        df = sheets.get("DeliveryStatusDeliveryAutomatio", pd.DataFrame())
        for _, r in df.iterrows():
            cur.execute("""
                INSERT INTO delivery_automation
                  (id,project_id,period,total_automated_tcs,automation_percentage,no_of_manual_tc,tc_automable,updated_by,updated_on,is_saved)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (id) DO UPDATE SET
                  automation_percentage=EXCLUDED.automation_percentage,
                  total_automated_tcs=EXCLUDED.total_automated_tcs,
                  updated_on=EXCLUDED.updated_on
            """, (
                _i(r,'DeliveryStatusDeliveryAutomationMasterId'),
                _i(r,'DeliveryStatusPortfolioProjectMasterId'),
                r['Period'], _i(r,'TotalAutomatedTCs'), _f(r,'AutomationPercentage'),
                _i(r,'NoOfManualTC'), _i(r,'TCAutomable'), _i(r,'UpdatedBy'),
                _ts(r,'UpdatedOn'), _i(r,'IsSaved'),
            ))
            total += 1

        # Quality
        df = sheets.get("DeliveryStatusDeliveryQualityMa", pd.DataFrame())
        for _, r in df.iterrows():
            cur.execute("""
                INSERT INTO delivery_quality
                  (id,project_id,period,total_written_tcs,total_executed_tcs,total_logged_defects,total_closed_defects,total_production_defects,updated_by,updated_on,is_saved)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (id) DO UPDATE SET
                  total_logged_defects=EXCLUDED.total_logged_defects,
                  total_closed_defects=EXCLUDED.total_closed_defects,
                  total_production_defects=EXCLUDED.total_production_defects,
                  updated_on=EXCLUDED.updated_on
            """, (
                _i(r,'DeliveryStatusDeliveryQualityMasterId'),
                _i(r,'DeliveryStatusPortfolioProjectMasterId'),
                r['Period'], _i(r,'TotalWrittenTCs'), _i(r,'TotalExecutedTCs'),
                _i(r,'TotalLoggedDefects'), _i(r,'TotalClosedDefects'),
                _i(r,'TotalProductionDefects'), _i(r,'UpdatedBy'),
                _ts(r,'UpdatedOn'), _i(r,'IsSaved'),
            ))
            total += 1

        # Audit log
        cur.execute(
            "INSERT INTO upload_log (user_id, filename, rows_inserted) VALUES (%s,%s,%s)",
            (user_id, filename, total)
        )

    return total


# ── Type coercion helpers ─────────────────────────────────────────────────────

def _i(row: Any, col: str):
    v = row.get(col) if hasattr(row,'get') else row[col]
    if v is None: return None
    try:
        f = float(v)
        import math
        if math.isnan(f): return None
        return int(f)
    except (TypeError, ValueError):
        return None

def _f(row: Any, col: str):
    v = row.get(col) if hasattr(row,'get') else row[col]
    if v is None: return None
    try:
        import math
        f = float(v)
        return None if math.isnan(f) else f
    except (TypeError, ValueError):
        return None

def _s(row: Any, col: str):
    v = row.get(col) if hasattr(row,'get') else row[col]
    if v is None: return None
    s = str(v).strip()
    return None if s.lower() in ('nan','none','') else s

def _ts(row: Any, col: str):
    v = row.get(col) if hasattr(row,'get') else row[col]
    if v is None: return None
    try:
        return str(v)[:23]
    except Exception:
        return None


# ── Build Excel-compatible sheets from DB for AI chat ─────────────────────────

def build_sheets_from_db() -> dict:
    """
    Query all 5 delivery tables and return DataFrames with the exact same
    column names as the original Excel sheets so ai_engine chat works
    identically whether data came from Excel or the database.
    """
    import pandas as pd

    PID = "DeliveryStatusPortfolioProjectMasterId"

    dev_rows  = query("SELECT * FROM delivery_development")
    qual_rows = query("SELECT * FROM delivery_quality")
    team_rows = query("SELECT * FROM delivery_team_count")
    auto_rows = query("SELECT * FROM delivery_automation")
    dash_rows = query("SELECT * FROM delivery_dashboard")

    print(f"[DB] build_sheets_from_db: dev={len(dev_rows)} qual={len(qual_rows)} team={len(team_rows)} auto={len(auto_rows)} dash={len(dash_rows)}")

    dev_df = pd.DataFrame([{
        PID:                          r["project_id"],
        "Period":                     r["period"],
        "ReleaseNo":                  r["release_no"],
        "SprintNo":                   r["sprint_no"],
        "TotalStories":               r["total_stories"],
        "TotalCompletedStories":      r["total_completed_stories"],
        "SprintVelocity":             float(r["sprint_velocity"]) if r["sprint_velocity"] is not None else None,
        "UpdatedBy":                  r["updated_by"],
        "UpdatedOn":                  r["updated_on"],
        "IsSubmitted":                r["is_submitted"],
    } for r in dev_rows]) if dev_rows else pd.DataFrame()

    qual_df = pd.DataFrame([{
        PID:                           r["project_id"],
        "Period":                      r["period"],
        "TotalWrittenTCs":             r["total_written_tcs"],
        "TotalExecutedTCs":            r["total_executed_tcs"],
        "TotalLoggedDefects":          r["total_logged_defects"],
        "TotalClosedDefects":          r["total_closed_defects"],
        "TotalProductionDefects":      r["total_production_defects"],
        "UpdatedBy":                   r["updated_by"],
        "UpdatedOn":                   r["updated_on"],
        "IsSaved":                     r["is_saved"],
    } for r in qual_rows]) if qual_rows else pd.DataFrame()

    team_df = pd.DataFrame([{
        PID:                           r["project_id"],
        "Period":                      r["period"],
        "Onsite":                      r["onsite"],
        "OnsiteFlex":                  r["onsite_flex"],
        "Offshore":                    r["offshore"],
        "OffshoreFlex":                r["offshore_flex"],
        "Total":                       r["total"],
        "OnsiteOffshoreRatio":         None,
        "OPT":                         r["opt"],
        "HTD":                         r["htd"],
        "UpdatedBy":                   r["updated_by"],
        "UpdatedOn":                   r["updated_on"],
        "IsSaved":                     r["is_saved"],
    } for r in team_rows]) if team_rows else pd.DataFrame()

    auto_df = pd.DataFrame([{
        PID:                           r["project_id"],
        "Period":                      r["period"],
        "TotalAutomatedTCs":           r["total_automated_tcs"],
        "AutomationPercentage":        float(r["automation_percentage"]) if r["automation_percentage"] is not None else 0.0,
        "NoOfManualTC":                r["no_of_manual_tc"],
        "TCAutomable":                 r["tc_automable"],
        "UpdatedBy":                   r["updated_by"],
        "UpdatedOn":                   r["updated_on"],
        "IsSaved":                     r["is_saved"],
    } for r in auto_rows]) if auto_rows else pd.DataFrame()

    dash_df = pd.DataFrame([{
        PID:                           r["project_id"],
        "Period":                      r["period"],
        "DeliveryStatus":              r["delivery_status"],
        "QualityStatus":               r["quality_status"],
        "FinancialsStatus":            r["financials_status"],
        "Status":                      r["status"],
        "Remarks":                     r["remarks"],
        "IsApproved":                  r["is_approved"],
        "Updatedby":                   r["updated_by"],
        "UpdatedOn":                   r["updated_on"],
        "Issaved":                     r["is_saved"],
    } for r in dash_rows]) if dash_rows else pd.DataFrame()

    return {
        "DeliveryStatusDeliveryDevelopme": dev_df,
        "DeliveryStatusDeliveryQualityMa": qual_df,
        "DeliveryStatusDeliveryTeamCount": team_df,
        "DeliveryStatusDeliveryAutomatio": auto_df,
        "DeliveryStatusDashboardMaster":   dash_df,
    }