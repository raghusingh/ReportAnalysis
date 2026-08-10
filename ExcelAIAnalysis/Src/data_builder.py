"""
data_builder.py
Processes an uploaded Excel file into the JSON data structure
consumed by the React dashboard. Pure pandas — zero LLM calls.
"""
from __future__ import annotations
import io
import pandas as pd
from typing import Optional

SHEET_DASHBOARD  = "DeliveryStatusDashboardMaster"
SHEET_TEAM       = "DeliveryStatusDeliveryTeamCount"
SHEET_DEV        = "DeliveryStatusDeliveryDevelopme"
SHEET_QUALITY    = "DeliveryStatusDeliveryQualityMa"
SHEET_AUTOMATION = "DeliveryStatusDeliveryAutomatio"
PID = "DeliveryStatusPortfolioProjectMasterId"

PERIOD_ORDER = [
    "AUG-2025-H1","AUG-2025-H2","SEP-2025-H1","SEP-2025-H2",
    "OCT-2025-H1","OCT-2025-H2","NOV-2025-H1","NOV-2025-H2",
    "DEC-2025-H1","DEC-2025-H2","JAN-2026-H1","JAN-2026-H2",
]
PERIOD_LABEL = {p: p.replace("-2025","").replace("-2026","") for p in PERIOD_ORDER}

# Project → account / portfolio / display-name mapping
# Derived from actual data analysis
# ── Project metadata ─────────────────────────────────────────────────────────
# Groupings derived from actual Excel data (updater IDs identify teams).
# NOTE: Real sub-project names live in DeliveryStatusPortfolioProjectMaster
# which is not included in this Excel export. Replace "name" values below
# with the actual names once that table is available.

PROJECT_META: dict[int, dict] = {
    # BrightSpeed (updater 137) — team + quality + automation data
    1:  {"name": "BS-Project 1",  "portfolio": "E2E",       "account": "BrightSpeed"},
    3:  {"name": "BS-Project 3",  "portfolio": "E2E",       "account": "BrightSpeed"},
    22: {"name": "BS-Project 22", "portfolio": "EW",        "account": "BrightSpeed"},
    24: {"name": "BS-Project 24", "portfolio": "EW",        "account": "BrightSpeed"},
    25: {"name": "BS-Project 25", "portfolio": "EW",        "account": "BrightSpeed"},
    26: {"name": "BS-Project 26", "portfolio": "EW",        "account": "BrightSpeed"},
    27: {"name": "BS-Project 27", "portfolio": "EW",        "account": "BrightSpeed"},
    86: {"name": "BS-Broadband",  "portfolio": "Broadband", "account": "BrightSpeed"},

    # NCC (updater 209) — screenshot confirmed IPM portfolio for 5 & 34
    5:  {"name": "IPM Dev",       "portfolio": "IPM",     "account": "NCC"},
    8:  {"name": "NCC-Project 8", "portfolio": "Support", "account": "NCC"},
    32: {"name": "NCC-Project 32","portfolio": "Support", "account": "NCC"},
    33: {"name": "NCC-Project 33","portfolio": "Support", "account": "NCC"},
    34: {"name": "Test 3",        "portfolio": "IPM",     "account": "NCC"},
    41: {"name": "NCC-Project 41","portfolio": "Support", "account": "NCC"},
    42: {"name": "NCC-Project 42","portfolio": "Support", "account": "NCC"},
    43: {"name": "NCC-Project 43","portfolio": "Support", "account": "NCC"},

    # Convergence (updater 65338)
    13: {"name": "Conv-Project 13","portfolio": "EW",   "account": "Convergence"},
    19: {"name": "Conv-Project 19","portfolio": "FBCT", "account": "Convergence"},
    56: {"name": "Conv-Project 56","portfolio": "EW",   "account": "Convergence"},

    # Deloitte (updater 65338)
    70: {"name": "Del-Project 70", "portfolio": "Audit", "account": "Deloitte"},
    71: {"name": "Del-Project 71", "portfolio": "Audit", "account": "Deloitte"},

    # Coinstar (updaters 40045 + 7051) — full 12-period velocity + quality + automation
    80: {"name": "GPR",     "portfolio": "GPR", "account": "Coinstar"},
    81: {"name": "RRT",     "portfolio": "RRT", "account": "Coinstar"},

    # Verizon (updaters 12301 + 40045) — 11-12 periods
    82: {"name": "RyDE UK", "portfolio": "RyDE", "account": "Verizon"},
    83: {"name": "RyDE US", "portfolio": "RyDE", "account": "Verizon"},

    # Western (updater 43537)
    88: {"name": "NOC",          "portfolio": "NOC",     "account": "Western"},
    89: {"name": "Field Support", "portfolio": "Support", "account": "Western"},
    90: {"name": "Infra-A",       "portfolio": "Infra",   "account": "Western"},
    91: {"name": "Infra-B",       "portfolio": "Infra",   "account": "Western"},
    92: {"name": "Infra-C",       "portfolio": "Infra",   "account": "Western"},
}


def _safe_float(v) -> Optional[float]:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _latest_period_row(df: pd.DataFrame) -> Optional[pd.Series]:
    """Return the row from the most recent period that appears in the dataframe."""
    for p in reversed(PERIOD_ORDER):
        sub = df[df["Period"] == p]
        if not sub.empty:
            return sub.iloc[0]
    return None


def _find_sheet(sheets: dict[str, pd.DataFrame], keywords: list[str]) -> pd.DataFrame:
    for kw in keywords:
        for sname, df in sheets.items():
            if kw.lower() in sname.lower():
                return df
    return pd.DataFrame()


def build_dashboard_data(file_bytes: bytes) -> dict:
    """
    Parse the Excel file and return the full dashboard data structure:

    {
      account: {
        portfolio: {
          onsite, offshore, total, avg_velocity,
          vel_trend: [{period, v}],
          def_trend: [{period, logged, closed, prod}],
          sub_rag:   [{name, ov, del, qual, fin, remark, on, off, tot, vel}]
        }
      }
    }
    """
    sheets = pd.read_excel(io.BytesIO(file_bytes), sheet_name=None)

    dash = _find_sheet(sheets, [SHEET_DASHBOARD, "Dashboard"])
    team = _find_sheet(sheets, [SHEET_TEAM, "TeamCount", "Team"])
    dev  = _find_sheet(sheets, [SHEET_DEV, "Develop"])
    qual = _find_sheet(sheets, [SHEET_QUALITY, "Quality"])

    # Coerce numeric columns
    if not dev.empty and "SprintVelocity" in dev.columns:
        dev["SprintVelocity"] = pd.to_numeric(dev["SprintVelocity"], errors="coerce")
    for col in ["TotalLoggedDefects", "TotalClosedDefects", "TotalProductionDefects"]:
        if not qual.empty and col in qual.columns:
            qual[col] = pd.to_numeric(qual[col], errors="coerce").fillna(0)

    # Build dynamic project metadata if Account Details or PortfolioProject sheet is present
    acc_df = _find_sheet(sheets, ["Account Details", "PortfolioProjectMaster", "PortfolioProject"])
    if not acc_df.empty and PID in acc_df.columns:
        active_meta = {}
        for _, row in acc_df.iterrows():
            try:
                pid = int(row[PID])
                sub_name = str(row.get("SubProjectName") or row.get("name") or f"Project {pid}")
                port_name = str(row.get("PortfolioName") or row.get("portfolio") or "General")
                acc_name = str(row.get("Account") or row.get("account") or "General")
                active_meta[pid] = {
                    "name": sub_name,
                    "portfolio": port_name,
                    "account": acc_name,
                }
            except Exception:
                pass
    else:
        active_meta = dict(PROJECT_META)

    # Discover any unmapped PIDs from data sheets
    all_pids = set()
    for df_item in [dash, team, dev, qual]:
        if not df_item.empty and PID in df_item.columns:
            all_pids.update(df_item[PID].dropna().unique().astype(int))

    for pid in all_pids:
        if pid not in active_meta:
            active_meta[pid] = {
                "name": f"Project {pid}",
                "portfolio": "General",
                "account": "General",
            }

    # Build account → portfolio → [project_id] index
    acc_port_map: dict[str, dict[str, list[int]]] = {}
    for pid, meta in active_meta.items():
        acc_port_map \
            .setdefault(meta["account"], {}) \
            .setdefault(meta["portfolio"], []) \
            .append(pid)

    result: dict = {}

    for acc, portfolios in acc_port_map.items():
        acc_result = {}

        for port, pids in portfolios.items():
            # ── Team (latest period with data) ────────────────────────────
            t = team[team[PID].isin(pids)] if not team.empty else pd.DataFrame()
            row = _latest_period_row(t) if not t.empty else None
            onsite   = int(row["Onsite"])   if row is not None and "Onsite" in row else 0
            offshore = int(row["Offshore"]) if row is not None and "Offshore" in row else 0
            total_hc = int(row["Total"])    if row is not None and "Total" in row else 0

            # ── Velocity trend ────────────────────────────────────────────
            d = dev[dev[PID].isin(pids)] if not dev.empty else pd.DataFrame()
            vel_trend = []
            for p in PERIOD_ORDER:
                vals = d[d["Period"] == p]["SprintVelocity"].dropna() if not d.empty and "Period" in d.columns else pd.Series()
                if not vals.empty:
                    vel_trend.append({
                        "period": PERIOD_LABEL[p],
                        "v":      round(float(vals.mean()), 1),
                    })

            # ── Defect trend ──────────────────────────────────────────────
            q = qual[qual[PID].isin(pids)] if not qual.empty else pd.DataFrame()
            def_trend = []
            for p in PERIOD_ORDER:
                sub = q[q["Period"] == p] if not q.empty and "Period" in q.columns else pd.DataFrame()
                if not sub.empty and sub["TotalLoggedDefects"].sum() > 0:
                    def_trend.append({
                        "period": PERIOD_LABEL[p],
                        "logged": int(sub["TotalLoggedDefects"].sum()),
                        "closed": int(sub["TotalClosedDefects"].sum()),
                        "prod":   int(sub["TotalProductionDefects"].sum()),
                    })

            # ── Avg velocity ──────────────────────────────────────────────
            all_v = [x["v"] for x in vel_trend]
            avg_velocity = round(sum(all_v) / len(all_v), 1) if all_v else None

            # ── Sub-project RAG rows ──────────────────────────────────────
            sub_rag = []
            for pid in pids:
                d_pid = dash[dash[PID] == pid] if not dash.empty else pd.DataFrame()
                latest = _latest_period_row(d_pid) if not d_pid.empty else None

                remark = str(latest.get("Remarks", "")) if latest is not None else ""
                if remark.lower() in ("nan", "none", ""):
                    remark = ""

                # Per-sub team
                t_sub = team[team[PID] == pid] if not team.empty else pd.DataFrame()
                sub_row = _latest_period_row(t_sub) if not t_sub.empty else None
                sp_on  = int(sub_row["Onsite"])   if sub_row is not None and "Onsite" in sub_row else 0
                sp_off = int(sub_row["Offshore"]) if sub_row is not None and "Offshore" in sub_row else 0
                sp_tot = int(sub_row["Total"])    if sub_row is not None and "Total" in sub_row else 0

                # Per-sub velocity
                d_sub = dev[dev[PID] == pid] if not dev.empty else pd.DataFrame()
                if not d_sub.empty and "SprintVelocity" in d_sub.columns:
                    avg_v = d_sub["SprintVelocity"].mean()
                    avg_v_val = round(float(avg_v), 1) if pd.notna(avg_v) else None
                else:
                    avg_v_val = None

                sub_rag.append({
                    "id":     pid,
                    "name":   active_meta[pid]["name"],
                    "ov":     str(latest.get("Status",          "N/A")) if latest is not None else "N/A",
                    "del":    str(latest.get("DeliveryStatus",  "N/A")) if latest is not None else "N/A",
                    "qual":   str(latest.get("QualityStatus",   "N/A")) if latest is not None else "N/A",
                    "fin":    str(latest.get("FinancialsStatus","N/A")) if latest is not None else "N/A",
                    "remark": remark,
                    "on":     sp_on,
                    "off":    sp_off,
                    "tot":    sp_tot,
                    "vel":    avg_v_val,
                })

            # Per-project velocity trends (one series per project)
            vel_by_project = []
            for pid in pids:
                d_pid = dev[dev[PID] == pid] if not dev.empty else pd.DataFrame()
                if d_pid.empty:
                    continue
                proj_trend = []
                for p in PERIOD_ORDER:
                    vals = d_pid[d_pid["Period"] == p]["SprintVelocity"].dropna() if "Period" in d_pid.columns and "SprintVelocity" in d_pid.columns else pd.Series()
                    if not vals.empty:
                        proj_trend.append({
                            "period": PERIOD_LABEL[p],
                            "v":      round(float(vals.iloc[0]), 1),
                        })
                if proj_trend:
                    vel_by_project.append({
                        "name":  active_meta[pid]["name"],
                        "trend": proj_trend,
                    })

            # Per-project defect trends
            def_by_project = []
            for pid in pids:
                q_pid = qual[qual[PID] == pid] if not qual.empty else pd.DataFrame()
                if q_pid.empty:
                    continue
                proj_trend = []
                for p in PERIOD_ORDER:
                    sub = q_pid[q_pid["Period"] == p] if "Period" in q_pid.columns else pd.DataFrame()
                    if not sub.empty and sub["TotalLoggedDefects"].sum() > 0:
                        proj_trend.append({
                            "period": PERIOD_LABEL[p],
                            "logged": int(sub["TotalLoggedDefects"].sum()),
                            "closed": int(sub["TotalClosedDefects"].sum()),
                            "prod":   int(sub["TotalProductionDefects"].sum()),
                        })
                if proj_trend:
                    def_by_project.append({
                        "name":  active_meta[pid]["name"],
                        "trend": proj_trend,
                    })

            # ── Team trend ────────────────────────────────────────────────
            team_trend = []
            for p in PERIOD_ORDER:
                sub = t[t["Period"] == p] if not t.empty and "Period" in t.columns else pd.DataFrame()
                if not sub.empty:
                    ons = int(sub["Onsite"].sum()) if "Onsite" in sub.columns else 0
                    offs = int(sub["Offshore"].sum()) if "Offshore" in sub.columns else 0
                    tot = int(sub["Total"].sum()) if "Total" in sub.columns else 0
                    team_trend.append({
                        "period": PERIOD_LABEL[p],
                        "onsite": ons,
                        "offshore": offs,
                        "total": tot
                    })

            acc_result[port] = {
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

        if acc_result:
            result[acc] = acc_result

    return result


def get_raw_sheets(file_bytes: bytes) -> dict[str, pd.DataFrame]:
    """Return all sheets as DataFrames — used by the AI chat engine."""
    return pd.read_excel(io.BytesIO(file_bytes), sheet_name=None)