"""
ai_engine.py
Two LangGraph graphs:

1. DashboardCommandGraph  — understands "change velocity chart to area",
   "move defect trend above RAG table", "generate PPT for Verizon".
   Returns a structured command the React frontend executes locally.

2. DataChatGraph  — free-form natural language queries against the raw
   Excel sheets. Returns text analysis + optional chart data.
"""
from __future__ import annotations

import json
import os
import re
import traceback
from typing import Optional, TypedDict

import pandas as pd
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.graph import END, StateGraph


# ── LLM ──────────────────────────────────────────────────────────────────────

def _llm() -> ChatGoogleGenerativeAI:
    key = os.getenv("GOOGLE_API_KEY")
    if not key:
        raise RuntimeError("GOOGLE_API_KEY is not set in .env")
    return ChatGoogleGenerativeAI(
        model="gemini-3-flash-preview",  # correct model name
        google_api_key=key,
        # Remove location and project — those are Vertex AI params only
    )

def _text(content) -> str:
    """
    Safely extract plain text from a Gemini response.
    resp.content can be a str OR a list of content blocks
    e.g. [{'type': 'text', 'text': '...'}]
    """
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict):
                parts.append(block.get("text", ""))
            elif hasattr(block, "text"):
                parts.append(block.text)
        return "".join(parts)
    return str(content)


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# GRAPH 1 — Dashboard command graph
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

class CmdState(TypedDict):
    message:          str
    account:          str
    portfolio:        str
    layout:           list[str]   # current panel order, e.g. ["velocity","defects","remarks","rag"]
    raw_cmd:          dict
    validated_cmd:    dict
    reply:            str
    error:            Optional[str]
    _dashboard_data:  dict        # full data blob, used for PPT generation context


_CMD_SYSTEM = """
You are a dashboard command parser. The user is looking at a delivery status dashboard
and wants to make changes. Parse their message into a JSON command object.
Output ONLY valid JSON — no markdown, no explanation.

ALLOWED ACTIONS:
  "change_chart"     — change chart type for a panel
  "filter_chart"     — filter a chart to specific months/periods AND show AI insight
  "filter_dashboard" — filter the ENTIRE dashboard to a specific period (e.g. 'JAN-H1', 'AUG-H2') or 'All'
  "move_panel"       — reorder a panel up or down
  "generate_ppt"     — generate a PowerPoint presentation
  "show_insight"     — ask for AI insight about the overall portfolio data
  "unknown"          — cannot understand the command

CHART PANELS: "velocity", "defects"
CHART TYPES: "line", "bar", "area", "scatter", "radar", "pie", "donut"
MOVE DIRECTIONS: "up", "down", "top", "bottom"
ALL PANELS (for ordering): "velocity", "defects", "remarks", "rag"
MONTHS: "AUG", "SEP", "OCT", "NOV", "DEC", "JAN"
VALID PERIODS: "AUG-H1", "AUG-H2", "SEP-H1", "SEP-H2", "OCT-H1", "OCT-H2", "NOV-H1", "NOV-H2", "DEC-H1", "DEC-H2", "JAN-H1", "JAN-H2"

JSON SCHEMA:
{
  "action": "change_chart",
  "panel":  "velocity",
  "chart_type": "area",
  "direction": "up",
  "scope": "current",
  "insight_question": null,
  "filter_months": [],
  "filter_from": null,
  "filter_to": null,
  "period": "All"
}

USE "filter_dashboard" when the user asks to filter the entire page, dashboard, or data points by a duration, period, half, or specific period like "Jan 2026- H1" or "Aug H2". Map the period string to the matched VALID PERIOD (e.g. "Jan 2026- H1" -> "JAN-H1"). Use "All" to reset or clear filters.

EXAMPLES:
"Filter out the entire dashboard by applying the duration for Jan 2026- H1"
→ {"action":"filter_dashboard","period":"JAN-H1"}

"Filter dashboard to Aug H2"
→ {"action":"filter_dashboard","period":"AUG-H2"}

"show all periods on dashboard"
→ {"action":"filter_dashboard","period":"All"}

"change velocity chart to area"
→ {"action":"change_chart","panel":"velocity","chart_type":"area"}

"show defect trend for oct nov dec"
→ {"action":"filter_chart","panel":"defects","filter_months":["OCT","NOV","DEC"]}

"show velocity from sep to nov"
→ {"action":"filter_chart","panel":"velocity","filter_from":"SEP","filter_to":"NOV"}

"show me oct and nov defects as bar"
→ {"action":"filter_chart","panel":"defects","filter_months":["OCT","NOV"],"chart_type":"bar"}

"reset defect chart to all periods"
→ {"action":"filter_chart","panel":"defects","filter_months":[]}

"move velocity up"
→ {"action":"move_panel","panel":"velocity","direction":"up"}

"put remarks at the bottom"
→ {"action":"move_panel","panel":"remarks","direction":"bottom"}

"generate PPT for this portfolio"
→ {"action":"generate_ppt","scope":"current"}

"what does the velocity trend tell us?"
→ {"action":"show_insight","insight_question":"What does the velocity trend indicate?"}

"why did defects spike in october?"
→ {"action":"show_insight","panel":"defects","insight_question":"Why did defects spike in October?"}

"make velocity a pie chart"
→ {"action":"change_chart","panel":"velocity","chart_type":"pie"}
"""

ALLOWED_ACTIONS    = {"change_chart","filter_chart","filter_dashboard","move_panel","generate_ppt","show_insight","unknown"}
ALLOWED_PANELS     = {"velocity","defects","automation","remarks","rag"}
ALLOWED_CHART_TYPES= {"line","bar","area","scatter","radar","pie","donut"}
ALLOWED_DIRECTIONS = {"up","down","top","bottom"}


def _cmd_parse(state: CmdState) -> CmdState:
    llm  = _llm()
    resp = llm.invoke([
        SystemMessage(content=_CMD_SYSTEM),
        HumanMessage(content=state["message"]),
    ])
    try:
        text = re.sub(r"```(?:json)?|```", "", _text(resp.content).strip()).strip()
        cmd  = json.loads(text)
    except Exception as e:
        return {**state, "error": f"Parse failed: {e}", "raw_cmd": {}}
    return {**state, "raw_cmd": cmd, "error": None}


def _cmd_validate(state: CmdState) -> CmdState:
    if state.get("error"):
        return state
    cmd = dict(state["raw_cmd"])

    action = cmd.get("action", "unknown")
    if action not in ALLOWED_ACTIONS:
        action = "unknown"
    cmd["action"] = action

    if action == "change_chart":
        if cmd.get("panel") not in ALLOWED_PANELS:
            return {**state, "error": f"Unknown panel: {cmd.get('panel')}"}
        if cmd.get("chart_type") not in ALLOWED_CHART_TYPES:
            return {**state, "error": f"Unknown chart type: {cmd.get('chart_type')}"}

    if action == "move_panel":
        if cmd.get("panel") not in ALLOWED_PANELS:
            return {**state, "error": f"Unknown panel: {cmd.get('panel')}"}
        if cmd.get("direction") not in ALLOWED_DIRECTIONS:
            return {**state, "error": "Direction must be up/down/top/bottom"}

    if action == "generate_ppt":
        cmd["scope"] = cmd.get("scope", "current")
        if cmd["scope"] not in ("current", "all"):
            cmd["scope"] = "current"

    return {**state, "validated_cmd": cmd}


def _cmd_execute(state: CmdState) -> CmdState:
    if state.get("error"):
        return state
    cmd = state["validated_cmd"]
    action = cmd["action"]

    if action == "change_chart":
        reply = (
            f"Changed the **{cmd['panel']}** chart to **{cmd['chart_type']}**. "
            f"The chart will re-render immediately."
        )

    elif action == "filter_dashboard":
        period = cmd.get("period", "All")
        if period == "All":
            reply = "Resetting the dashboard filter to show all periods."
        else:
            reply = f"Applying duration filter for **{period}** to the entire dashboard."

    elif action == "filter_chart":
        panel  = cmd.get("panel", "defects")
        months = cmd.get("filter_months", [])
        f_from = cmd.get("filter_from")
        f_to   = cmd.get("filter_to")

        # Build filtered data from portfolio data
        data = state.get("_dashboard_data", {})
        port_data = data.get(state["account"], {}).get(state["portfolio"], {})

        MONTH_ORDER = ["AUG","SEP","OCT","NOV","DEC","JAN"]

        def month_of(period: str) -> str:
            return period.split("-")[0]

        # Resolve month range
        if f_from and f_to and not months:
            fi = MONTH_ORDER.index(f_from) if f_from in MONTH_ORDER else 0
            ti = MONTH_ORDER.index(f_to)   if f_to   in MONTH_ORDER else len(MONTH_ORDER)-1
            months = MONTH_ORDER[fi:ti+1]

        # Build filtered chart data
        if panel == "defects":
            raw = port_data.get("def_trend", [])
            filtered = [d for d in raw if (not months or month_of(d["period"]) in months)]
            cmd["filtered_chart"] = {
                "panel":  "defects",
                "months": months,
                "data":   filtered,
            }
            if filtered:
                total_logged = sum(d["logged"] for d in filtered)
                total_closed = sum(d["closed"] for d in filtered)
                # LLM insight on filtered data
                llm  = _llm()
                resp = llm.invoke([
                    SystemMessage(content="Summarize this defect data in 2 sentences. Be specific with numbers."),
                    HumanMessage(content=str(filtered))
                ])
                insight = _text(resp.content).strip()
                label = "+".join(months) if months else "all periods"
                reply = f"Filtering **{panel}** chart to {label}. {insight}"
            else:
                reply = f"No defect data found for {'+'.join(months) if months else 'those periods'}."

        elif panel == "velocity":
            raw = port_data.get("vel_trend", [])
            filtered = [d for d in raw if (not months or month_of(d["period"]) in months)]
            cmd["filtered_chart"] = {
                "panel":  "velocity",
                "months": months,
                "data":   filtered,
            }
            if filtered:
                avg = round(sum(d["v"] for d in filtered) / len(filtered), 1)
                label = "+".join(months) if months else "all periods"
                reply = f"Filtering **velocity** chart to {label}. Average velocity: {avg}%."
            else:
                reply = f"No velocity data found for those periods."
        else:
            reply = f"Cannot filter **{panel}** chart by period."

    elif action == "move_panel":
        panel     = cmd["panel"]
        direction = cmd["direction"]
        # Only the top 3 panels are reorderable; rag is fixed in the bottom row
        TOP_PANELS = ["velocity", "defects", "remarks"]
        full_layout = list(state.get("layout", ["velocity","defects","rag","remarks"]))

        # Work only on the top-3 subset
        top = [p for p in full_layout if p in TOP_PANELS]
        fixed = [p for p in full_layout if p not in TOP_PANELS]

        if panel not in TOP_PANELS:
            reply = f"'{panel}' is in the fixed bottom row and cannot be moved."
        else:
            idx = top.index(panel) if panel in top else -1
            if idx == -1:
                top.append(panel)
                idx = len(top) - 1
            top.pop(idx)
            if direction == "up":
                top.insert(max(0, idx - 1), panel)
            elif direction == "down":
                top.insert(min(len(top), idx + 1), panel)
            elif direction == "top":
                top.insert(0, panel)
            else:  # bottom
                top.append(panel)
            new_layout = top + fixed
            cmd["new_layout"] = new_layout
            reply = f"Moved **{panel}** {direction}. New order: {' → '.join(top)}."

    elif action == "generate_ppt":
        scope = cmd.get("scope", "current")
        reply = (
            f"Generating PowerPoint for "
            f"{'this portfolio' if scope == 'current' else 'all accounts'}… "
            f"The file will download automatically when ready."
        )

    elif action == "show_insight":
        question = cmd.get("insight_question", state["message"])
        data     = state.get("_dashboard_data", {})
        port_data = data.get(state["account"], {}).get(state["portfolio"], {})
        context   = json.dumps({
            "portfolio": state["portfolio"],
            "account":   state["account"],
            "onsite":    port_data.get("onsite"),
            "offshore":  port_data.get("offshore"),
            "avg_velocity": port_data.get("avg_velocity"),
            "vel_trend": port_data.get("vel_trend", [])[:12],
            "def_trend": port_data.get("def_trend", [])[:12],
        })
        llm  = _llm()
        resp = llm.invoke([
            SystemMessage(content=(
                "You are a delivery metrics expert. Answer the question using the "
                "portfolio data provided. Be specific with numbers. Max 3 sentences."
            )),
            HumanMessage(content=f"Data: {context}\n\nQuestion: {question}"),
        ])
        reply = _text(resp.content).strip()
        cmd["insight_text"] = reply

    else:
        reply = "I didn't understand that command. Try: 'change velocity to area chart', 'move defects up', or 'generate PPT'."

    return {**state, "reply": reply, "validated_cmd": cmd}


def _route_cmd(state: CmdState) -> str:
    return "execute" if not state.get("error") else "error_reply"


def _error_reply(state: CmdState) -> CmdState:
    return {**state, "reply": f"Sorry, I couldn't process that: {state['error']}"}


def _build_cmd_graph():
    g = StateGraph(CmdState)
    g.add_node("parse",       _cmd_parse)
    g.add_node("validate",    _cmd_validate)
    g.add_node("execute",     _cmd_execute)
    g.add_node("error_reply", _error_reply)
    g.set_entry_point("parse")
    g.add_conditional_edges("parse",    _route_cmd, {"execute": "validate", "error_reply": "error_reply"})
    g.add_conditional_edges("validate", _route_cmd, {"execute": "execute",  "error_reply": "error_reply"})
    g.add_edge("execute",     END)
    g.add_edge("error_reply", END)
    return g.compile()


_CMD_GRAPH = None
def _get_cmd_graph():
    global _CMD_GRAPH
    if _CMD_GRAPH is None:
        _CMD_GRAPH = _build_cmd_graph()
    return _CMD_GRAPH


def run_dashboard_command(
    message:        str,
    account:        str,
    portfolio:      str,
    layout:         list[str],
    dashboard_data: dict,
) -> dict:
    """
    Returns:
      {
        action:       str,
        panel?:       str,
        chart_type?:  str,
        new_layout?:  list[str],
        scope?:       str,
        insight_text?:str,
        reply:        str,
        error?:       str,
      }
    """
    initial: CmdState = {
        "message":         message,
        "account":         account,
        "portfolio":       portfolio,
        "layout":          layout,
        "raw_cmd":         {},
        "validated_cmd":   {},
        "reply":           "",
        "error":           None,
        "_dashboard_data": dashboard_data,
    }
    result = _get_cmd_graph().invoke(initial)
    return {
        **result.get("validated_cmd", {}),
        "reply": result.get("reply", ""),
        "error": result.get("error"),
    }


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# GRAPH 2 — Free-form data chat graph
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

SHEET_MAP = {
    "DeliveryStatusDashboardMaster":     "dashboard",
    "DeliveryStatusDeliveryTeamCount":   "team",
    "DeliveryStatusDeliveryDevelopme":   "development",
    "DeliveryStatusDeliveryQualityMa":   "quality",
    "DeliveryStatusDeliveryAutomatio":   "automation",
}

ALLOWED_CHAT_METRICS = [
    "velocity","defects","team","automation","quality","projects","stories",
]
ALLOWED_CHAT_CHARTS  = ["bar","line","area","scatter","bubble","radar","pie"]
PERIOD_ORDER_CHAT    = [
    "AUG-2025-H1","AUG-2025-H2","SEP-2025-H1","SEP-2025-H2",
    "OCT-2025-H1","OCT-2025-H2","NOV-2025-H1","NOV-2025-H2",
    "DEC-2025-H1","DEC-2025-H2","JAN-2026-H1","JAN-2026-H2",
]
PERIOD_LABEL_CHAT = {p: p.replace("-2025","").replace("-2026","") for p in PERIOD_ORDER_CHAT}
COLORS_CHAT = ["#4f9cf9","#34d399","#f87171","#fbbf24","#a78bfa","#fb923c","#22d3ee"]
PID_COL = "DeliveryStatusPortfolioProjectMasterId"


class ChatState(TypedDict):
    message:      str
    intent:       dict
    chart_data:   dict
    analysis:     str
    error:        Optional[str]
    _sheets:      dict[str, pd.DataFrame]


_CHAT_SYSTEM = """
You are a delivery analytics query parser. Convert the user's natural language question
into a structured JSON intent. Output ONLY valid JSON — no markdown, no explanation.

METRICS:    velocity, defects, team, automation, quality, projects, stories
CHART TYPES: bar, line, area, scatter, bubble, radar, pie
GROUP BY:   period, month, project, account, portfolio
MONTHS:     AUG, SEP, OCT, NOV, DEC, JAN  (3-letter uppercase)
HALVES:     H1, H2

SUB-METRICS:
  defects:    logged, closed, open, production, close_rate
  team:       onsite, offshore, total, ratio
  quality:    written_tcs, executed_tcs, exec_rate
  automation: percentage, manual_tc, automable
  stories:    total, completed, completion_rate

JSON SCHEMA:
{
  "metric":       "velocity",
  "sub_metric":   null,
  "chart_type":   "line",
  "filters": {
    "months":      [],
    "half":        null,
    "project_ids": [],
    "account":     null,
    "portfolio":   null,
    "month_range": {"from": null, "to": null}
  },
  "group_by":     "period",
  "sort":         "desc",
  "top_n":        null,
  "compare_halves": false
}

EXAMPLES:
"Show velocity trend for Coinstar GPR"
→ {"metric":"velocity","chart_type":"line","filters":{"portfolio":"GPR","account":"Coinstar"},"group_by":"period"}

"Which 5 projects have most defects?"
→ {"metric":"defects","chart_type":"bar","group_by":"project","sort":"desc","top_n":5}

"Compare H1 vs H2 team size"
→ {"metric":"team","chart_type":"bar","group_by":"period","compare_halves":true}

"Automation coverage by project bar chart"
→ {"metric":"automation","sub_metric":"percentage","chart_type":"bar","group_by":"project"}

"Defect close rate for Verizon RyDE"
→ {"metric":"defects","sub_metric":"close_rate","chart_type":"bar","filters":{"portfolio":"RyDE","account":"Verizon"},"group_by":"project"}

"Sep to Nov velocity"
→ {"metric":"velocity","chart_type":"line","filters":{"month_range":{"from":"SEP","to":"NOV"}},"group_by":"period"}
"""

# Project meta lookup for chat engine
from Src.data_builder import PROJECT_META as _PM

_PROJ_BY_ACCOUNT: dict[str, list[int]]    = {}
_PROJ_BY_PORTFOLIO: dict[str, list[int]]  = {}
for _pid, _meta in _PM.items():
    _PROJ_BY_ACCOUNT.setdefault(_meta["account"], []).append(_pid)
    _PROJ_BY_PORTFOLIO.setdefault(_meta["portfolio"], []).append(_pid)


def _chat_parse(state: ChatState) -> ChatState:
    llm  = _llm()
    resp = llm.invoke([
        SystemMessage(content=_CHAT_SYSTEM),
        HumanMessage(content=state["message"]),
    ])
    try:
        text   = re.sub(r"```(?:json)?|```", "", _text(resp.content).strip()).strip()
        intent = json.loads(text)
    except Exception as e:
        return {**state, "error": f"Parse failed: {e}", "intent": {}}
    return {**state, "intent": intent, "error": None}


def _chat_execute(state: ChatState) -> ChatState:
    if state.get("error"):
        return state
    try:
        chart_data = _run_chat_query(state["intent"], state.get("_sheets", {}))
        return {**state, "chart_data": chart_data}
    except Exception as e:
        return {**state, "error": f"Query failed: {e}\n{traceback.format_exc()}", "chart_data": {}}


def _run_chat_query(intent: dict, sheets: dict) -> dict:
    metric   = intent.get("metric", "velocity")
    chart    = intent.get("chart_type", "bar")
    grpby    = intent.get("group_by", "period")
    f        = intent.get("filters") or {}
    sort     = intent.get("sort", "desc")
    top_n    = intent.get("top_n")
    cmp_h    = intent.get("compare_halves", False)
    sub      = intent.get("sub_metric")

    C = COLORS_CHAT

    def ds(label, data, color, fill=False):
        return {"label": label, "data": data, "backgroundColor": color,
                "borderColor": color, "fill": fill}

    def res(labels, datasets, chart_type, title, y="", x=""):
        return {"labels": labels, "datasets": datasets, "chart_type": chart_type,
                "title": title, "y_label": y, "x_label": x}

    def pl(p): return PERIOD_LABEL_CHAT.get(p, p)

    def filter_pids(df: pd.DataFrame) -> pd.DataFrame:
        if PID_COL not in df.columns:
            return df
        acc   = f.get("account")
        port  = f.get("portfolio")
        pids  = f.get("project_ids") or []
        if pids:
            df = df[df[PID_COL].isin(pids)]
        elif acc and port:
            candidates = [p for p in _PROJ_BY_ACCOUNT.get(acc, [])
                          if p in _PROJ_BY_PORTFOLIO.get(port, [])]
            df = df[df[PID_COL].isin(candidates)]
        elif acc:
            df = df[df[PID_COL].isin(_PROJ_BY_ACCOUNT.get(acc, []))]
        elif port:
            df = df[df[PID_COL].isin(_PROJ_BY_PORTFOLIO.get(port, []))]
        return df

    def filter_periods(df: pd.DataFrame) -> pd.DataFrame:
        if "Period" not in df.columns:
            return df
        months = [m.upper()[:3] for m in (f.get("months") or []) if m.upper()[:3] in
                  ["AUG","SEP","OCT","NOV","DEC","JAN"]]
        mr = f.get("month_range") or {}
        if mr.get("from") and mr.get("to"):
            mo = ["AUG","SEP","OCT","NOV","DEC","JAN"]
            fi = mo.index(mr["from"].upper()[:3]) if mr["from"].upper()[:3] in mo else 0
            ti = mo.index(mr["to"].upper()[:3]) if mr["to"].upper()[:3] in mo else 11
            months = mo[fi:ti+1]
        if months:
            df = df[df["Period"].str.startswith(tuple(months))]
        if f.get("half"):
            df = df[df["Period"].str.endswith(f["half"])]
        return df

    def sort_topn_series(s: pd.Series) -> pd.Series:
        s = s.sort_values(ascending=(sort == "asc"))
        return s.head(top_n) if top_n else s

    def pid_name(pid: int) -> str:
        return _PM.get(pid, {}).get("name", f"P{pid}")

    # ── velocity ──────────────────────────────────────────────────────────
    if metric == "velocity":
        raw = sheets.get("DeliveryStatusDeliveryDevelopme", pd.DataFrame())
        df  = filter_periods(filter_pids(raw.copy()))
        df["SprintVelocity"] = pd.to_numeric(df["SprintVelocity"], errors="coerce")
        df  = df.dropna(subset=["SprintVelocity"])

        if cmp_h:
            h1 = df[df["Period"].str.endswith("H1")].groupby(df["Period"].str[:3])["SprintVelocity"].mean().round(1)
            h2 = df[df["Period"].str.endswith("H2")].groupby(df["Period"].str[:3])["SprintVelocity"].mean().round(1)
            idx = ["AUG","SEP","OCT","NOV","DEC","JAN"]
            idx = [m for m in idx if m in h1.index or m in h2.index]
            return res(idx, [ds("H1",  [round(h1.get(m,0),1) for m in idx], C[0]),
                             ds("H2", [round(h2.get(m,0),1) for m in idx], C[1])],
                       chart, "Sprint velocity: H1 vs H2", "Velocity (%)")

        if grpby == "project":
            grp = sort_topn_series(df.groupby(PID_COL)["SprintVelocity"].mean().round(1))
            return res([pid_name(int(i)) for i in grp.index],
                       [ds("Avg velocity", grp.values.tolist(), C[0])],
                       chart, "Sprint velocity by project", "Velocity (%)")

        grp = df.groupby("Period")["SprintVelocity"].mean().round(1)
        grp = grp.reindex([p for p in PERIOD_ORDER_CHAT if p in grp.index])
        return res([pl(p) for p in grp.index],
                   [ds("Avg velocity", grp.values.tolist(), C[0], chart=="area")],
                   chart, "Sprint velocity by period", "Velocity (%)")

    # ── defects ───────────────────────────────────────────────────────────
    elif metric == "defects":
        raw = sheets.get("DeliveryStatusDeliveryQualityMa", pd.DataFrame())
        df  = filter_periods(filter_pids(raw.copy()))
        for col in ["TotalLoggedDefects","TotalClosedDefects","TotalProductionDefects"]:
            if col in df.columns:
                df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)
        df["open"]       = df["TotalLoggedDefects"] - df["TotalClosedDefects"]
        df["close_rate"] = (df["TotalClosedDefects"] / df["TotalLoggedDefects"].replace(0,1) * 100).round(1)

        if sub == "close_rate":
            grp = sort_topn_series(df.groupby(PID_COL)["close_rate"].mean().round(1))
            return res([pid_name(int(i)) for i in grp.index],
                       [ds("Close rate %", grp.values.tolist(), C[1])],
                       chart, "Defect close rate by project", "Rate (%)")

        if sub == "open":
            grp = sort_topn_series(df.groupby(PID_COL)["open"].sum())
            return res([pid_name(int(i)) for i in grp.index],
                       [ds("Open defects", grp.values.tolist(), C[2])],
                       chart, "Open defects by project", "Count")

        if grpby == "project":
            grp = df.groupby(PID_COL)[["TotalLoggedDefects","TotalClosedDefects"]].sum()
            grp = grp.loc[sort_topn_series(grp["TotalLoggedDefects"]).index]
            return res([pid_name(int(i)) for i in grp.index],
                       [ds("Logged", grp["TotalLoggedDefects"].tolist(), C[2]),
                        ds("Closed", grp["TotalClosedDefects"].tolist(), C[1])],
                       chart, "Defects by project", "Count")

        grp = df.groupby("Period")[["TotalLoggedDefects","TotalClosedDefects"]].sum()
        grp = grp.reindex([p for p in PERIOD_ORDER_CHAT if p in grp.index])
        return res([pl(p) for p in grp.index],
                   [ds("Logged", grp["TotalLoggedDefects"].tolist(), C[2]),
                    ds("Closed", grp["TotalClosedDefects"].tolist(), C[1])],
                   chart, "Defects by period", "Count")

    # ── team ──────────────────────────────────────────────────────────────
    elif metric == "team":
        raw = sheets.get("DeliveryStatusDeliveryTeamCount", pd.DataFrame())
        df  = filter_periods(filter_pids(raw.copy()))

        if grpby == "project":
            grp = df.groupby(PID_COL)[["Onsite","Offshore","Total"]].mean().round(1)
            grp = grp.loc[sort_topn_series(grp["Total"]).index]
            return res([pid_name(int(i)) for i in grp.index],
                       [ds("Onsite",   grp["Onsite"].tolist(),   C[0]),
                        ds("Offshore", grp["Offshore"].tolist(), C[1])],
                       chart, "Team composition by project", "Headcount")

        grp = df.groupby("Period")[["Onsite","Offshore"]].mean().round(1)
        grp = grp.reindex([p for p in PERIOD_ORDER_CHAT if p in grp.index])
        return res([pl(p) for p in grp.index],
                   [ds("Onsite",   grp["Onsite"].tolist(),   C[0]),
                    ds("Offshore", grp["Offshore"].tolist(), C[1])],
                   chart, "Team composition by period", "Headcount")

    # ── automation ────────────────────────────────────────────────────────
    elif metric == "automation":
        raw = sheets.get("DeliveryStatusDeliveryAutomatio", pd.DataFrame())
        df  = filter_pids(raw.copy())
        df["AutomationPercentage"] = pd.to_numeric(df["AutomationPercentage"], errors="coerce").fillna(0)
        grp = sort_topn_series(df.groupby(PID_COL)["AutomationPercentage"].mean().round(1))
        return res([pid_name(int(i)) for i in grp.index],
                   [ds("Automation %", grp.values.tolist(), C[4])],
                   chart, "Automation % by project", "%")

    # ── quality ───────────────────────────────────────────────────────────
    elif metric == "quality":
        raw = sheets.get("DeliveryStatusDeliveryQualityMa", pd.DataFrame())
        df  = filter_periods(filter_pids(raw.copy()))
        for col in ["TotalWrittenTCs","TotalExecutedTCs","TotalLoggedDefects"]:
            if col in df.columns:
                df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)

        if sub == "exec_rate":
            df["exec_rate"] = (df["TotalExecutedTCs"]/df["TotalWrittenTCs"].replace(0,1)*100).round(1)
            grp = sort_topn_series(df.groupby(PID_COL)["exec_rate"].mean().round(1))
            return res([pid_name(int(i)) for i in grp.index],
                       [ds("Execution rate %", grp.values.tolist(), C[1])],
                       chart, "TC execution rate by project", "Rate (%)")

        if grpby == "project":
            grp = df.groupby(PID_COL)[["TotalWrittenTCs","TotalExecutedTCs"]].sum()
            grp = grp.loc[sort_topn_series(grp["TotalWrittenTCs"]).index]
            return res([pid_name(int(i)) for i in grp.index],
                       [ds("Written",  grp["TotalWrittenTCs"].tolist(),  C[0]),
                        ds("Executed", grp["TotalExecutedTCs"].tolist(), C[1])],
                       chart, "Test cases by project", "Count")

        grp = df.groupby("Period")[["TotalWrittenTCs","TotalExecutedTCs"]].sum()
        grp = grp.reindex([p for p in PERIOD_ORDER_CHAT if p in grp.index])
        return res([pl(p) for p in grp.index],
                   [ds("Written",  grp["TotalWrittenTCs"].tolist(),  C[0]),
                    ds("Executed", grp["TotalExecutedTCs"].tolist(), C[1])],
                   chart, "Test cases by period", "Count")

    # ── projects ──────────────────────────────────────────────────────────
    elif metric == "projects":
        raw = sheets.get("DeliveryStatusDashboardMaster", pd.DataFrame())
        df  = filter_periods(raw.copy())
        grp = df.groupby("Period")[PID_COL].count()
        grp = grp.reindex([p for p in PERIOD_ORDER_CHAT if p in grp.index])
        return res([pl(p) for p in grp.index],
                   [ds("Projects", grp.values.tolist(), C[3])],
                   chart or "bar", "Projects per period", "Count")

    raise ValueError(f"Unknown metric: {metric!r}")


def _chat_narrate(state: ChatState) -> ChatState:
    if state.get("error"):
        return {**state, "analysis": f"Error: {state['error']}"}
    chart = state["chart_data"]
    summary = {
        "title":   chart.get("title"),
        "labels":  chart.get("labels", [])[:8],
        "datasets": [{"label": d["label"], "sample": d.get("data", [])[:8]}
                     for d in chart.get("datasets", [])],
    }
    llm  = _llm()
    resp = llm.invoke([
        SystemMessage(content=(
            "You are a delivery analytics expert. Write 2-3 sentences of plain English "
            "insight about the chart data. Be specific with numbers. No bullets."
        )),
        HumanMessage(content=f"Question: {state['message']}\n\nChart: {json.dumps(summary)}"),
    ])
    return {**state, "analysis": _text(resp.content).strip()}


def _route_chat(state: ChatState) -> str:
    return "narrate" if not state.get("error") else "narrate"


def _build_chat_graph():
    g = StateGraph(ChatState)
    g.add_node("parse",   _chat_parse)
    g.add_node("execute", _chat_execute)
    g.add_node("narrate", _chat_narrate)
    g.set_entry_point("parse")
    g.add_conditional_edges("parse",   lambda s: "execute" if not s.get("error") else "narrate", {"execute":"execute","narrate":"narrate"})
    g.add_conditional_edges("execute", lambda s: "narrate",                                       {"narrate":"narrate"})
    g.add_edge("narrate", END)
    return g.compile()


_CHAT_GRAPH = None
def _get_chat_graph():
    global _CHAT_GRAPH
    if _CHAT_GRAPH is None:
        _CHAT_GRAPH = _build_chat_graph()
    return _CHAT_GRAPH


def run_data_chat(message: str, sheets: dict[str, pd.DataFrame]) -> dict:
    """
    Returns: { chart_data, analysis, intent, error }
    """
    initial: ChatState = {
        "message":    message,
        "intent":     {},
        "chart_data": {},
        "analysis":   "",
        "error":      None,
        "_sheets":    sheets,
    }
    result = _get_chat_graph().invoke(initial)
    return {
        "chart_data": result["chart_data"],
        "analysis":   result["analysis"],
        "intent":     result.get("intent", {}),
        "error":      result.get("error"),
    }