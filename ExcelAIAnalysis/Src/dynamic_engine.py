"""
Src/dynamic_engine.py
---------------------
Dynamic dashboard generator powered by LLM code-generation and local Python execution.
"""
from __future__ import annotations

import os
import re
import traceback
import pandas as pd
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI

def _llm() -> ChatGoogleGenerativeAI:
    key = os.getenv("GOOGLE_API_KEY")
    if not key:
        raise RuntimeError("GOOGLE_API_KEY is not set in .env")
    return ChatGoogleGenerativeAI(
        model="gemini-3-flash-preview",
        google_api_key=key,
    )

def _text(content) -> str:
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

# ── Prompts ───────────────────────────────────────────────────────────────────

_INITIAL_CODE_SYSTEM = """
You are an expert data scientist. Given a dataset schema containing sheet/table names, column details, and sample rows, write a Python function `build_dashboard(dfs: dict[str, pd.DataFrame]) -> dict` that aggregates and visualizes the data.

The generated dashboard MUST follow the exact layout, tiles, and multi-account structure of the DeliveryOS dashboard:
1. Identify if there is an Account column (e.g. 'Account', 'account', 'Client', 'Company').
   - If an Account dimension exists, group the dataset by Account into `account_data`.
   - If no Account dimension exists, put all data under a single account named "All Accounts".

2. For each Account, structure its dashboard as follows:
   - `summary_strip`: 4-6 global metrics rendered in a solid color top banner (e.g. Portfolios count, Total Headcount, Avg Velocity, Delivery Health, Logged Defects).
   - `tabs`: Horizontal navigation tabs representing ALL Portfolios or Segments under this Account.
   - `data`: A dictionary mapping each Portfolio/Tab name to its dashboard content:
     - `kpis` (Tiles): Render 4-6 KPI cards matching DeliveryOS tiles (e.g. Onsite, Offshore, Total HC, Sprint Velocity, Defects, Automation %). Each KPI must have `label`, `value`, and `subtext`.
     - `overview_table`: A project status overview table (RAG status indicator table) matching DeliveryOS columns: `["Project", "Delivery", "Quality", "Financials", "Status", "Remarks"]` or similar columns derived from the dataset.
     - `top_panels`: Up to 3 panels (rendered in a 3-column top grid) containing time-series and trend charts (e.g. Sprint Velocity Trend, Defect Tracking, Automation Coverage).
     - `bottom_panels`: Up to 2 panels (rendered in a 2-column bottom grid) containing resource allocation or breakdown charts (e.g. Resource Allocation Onsite vs Offshore, Health Mix).

Your function must return a JSON-serializable dictionary with the following schema:
{
  "title": "DeliveryOS Project Performance Dashboard",
  "summary": "High-level summary of the dataset and key insights.",
  "accounts": ["Account 1", "Account 2", ...],
  "account_data": {
    "Account 1": {
      "summary_strip": [
        { "label": "Portfolios", "value": "3" },
        { "label": "Total Headcount", "value": "1,020" },
        { "label": "Avg Velocity", "value": "84.5%" },
        { "label": "Delivery Health", "value": "78% Green" },
        { "label": "Logged Defects", "value": "142" }
      ],
      "tabs": ["Portfolio 1", "Portfolio 2", ...],
      "data": {
        "Portfolio 1": {
          "kpis": [
            { "label": "Onsite", "value": "18", "subtext": "55% of team" },
            { "label": "Offshore", "value": "15", "subtext": "45% of team" },
            { "label": "Total HC", "value": "33", "subtext": "Active resources" },
            { "label": "Sprint Velocity", "value": "82.4%", "subtext": "Avg velocity" },
            { "label": "Defects", "value": "12", "subtext": "Total logged" },
            { "label": "Automation", "value": "68%", "subtext": "Coverage %" }
          ],
          "overview_table": {
            "title": "Sub-project Status Overview",
            "columns": ["Project", "Delivery", "Quality", "Financials", "Status", "Remarks"],
            "rows": [
              {
                "cells": { "Project": "Proj A", "Delivery": "Green", "Quality": "Green", "Financials": "Green", "Status": "Green", "Remarks": "On track" },
                "status_col": "Status",
                "status_val": "Green"
              }
            ]
          },
          "top_panels": [
            {
              "id": "sprint_velocity",
              "title": "Sprint Velocity Trend",
              "type": "chart",
              "chart_type": "line",
              "data": {
                "labels": ["Aug H1", "Aug H2", ...],
                "datasets": [{ "label": "Velocity %", "data": [80, 85, ...] }]
              }
            }
          ],
          "bottom_panels": [
            {
              "id": "resource_mix",
              "title": "Resource Allocation (Onsite vs Offshore)",
              "type": "chart",
              "chart_type": "bar",
              "data": {
                "labels": ["Onsite", "Offshore"],
                "datasets": [{ "label": "Headcount", "data": [18, 15] }]
              }
            }
          ]
        }
      }
    }
  }
}
RULES:
1. Return ONLY valid Python code inside a ```python ... ``` block. Do not write markdown text before or after the code block.
2. The function MUST accept `dfs`, a dictionary mapping sheet names (strings) to pandas DataFrames.
3. Be robust to missing/NaN/Null values. Do NOT call `.fillna(0)` globally on metric columns (like SprintVelocity or AutomationPercentage) since 0.0 is a distinct valid metric. Instead, ignore NaNs using `.dropna()` or `.mean(skipna=True)`. If a mean calculation results in NaN, format it as "0" (or 0.0) or return 0. Use the number 0 instead of "N/A" or None.
4. IMPORTANT: Convert all numpy/pandas specific types (e.g., np.int64, np.float64, np.bool_) to standard Python types (int, float, str, bool) before returning, otherwise JSON serialization will fail. For example, use `.item()`, `int(x)`, `float(x)`, `.tolist()`, or call `to_dict(orient='records')` on dataframes.
5. Create structured tabs and align panels to top_panels (3-col) and bottom_panels (2-col) grids.
6. The KPI and Summary Strip values should be formatted nicely as strings.
7. Ensure chart labels are sorted logically (e.g., chronologically by date/period, or descending by metric size).
8. Import standard library modules, pandas, numpy inside the function if needed.
9. Column Casing & Presence Checks: Excel files uploaded dynamically can have varying column names or casing (e.g., 'UpdatedOn', 'updated_on', 'Updatedon'). Before referencing a column or using it in `.sort_values()`, always check if it is in the DataFrame columns, or search for it case-insensitively, to avoid KeyError crashes.
10. Portfolio/Tab Integrity: Always obtain the complete set of accounts and portfolios from the mapping sheet (e.g., 'Account Details' sheet) or by checking unique categories. Every portfolio tab under an account MUST have an entry in the returned `data` dictionary, even if there are no corresponding rows in the metrics sheets (e.g., 'DeliveryStatusDashboardMaster') due to time-period filtering (like 'JAN-2026-H1'). For portfolios with no data for the filtered duration, return default values (e.g. headcount 0, velocity "0", status "Green" and empty trend lists) rather than leaving the portfolio key out of `data`. Use the number 0 instead of "N/A".
11. Sprint Velocity Heatmap: If the dataset has multiple sub-projects/sprints, include a Sprint Velocity Heatmap comparison chart or table in the panels to match the standard DeliveryOS view!
"""

_REFINE_CODE_SYSTEM = """
You are an expert data scientist. You are given:
1. The dataset schema.
2. The current Python code that builds the tabbed, multi-grid DeliveryOS-style dashboard.
3. A user request / correction (e.g. "change the chart to area under the Corporate tab", "add a table for X", "recalculate average margin").

Your task is to modify the Python function `build_dashboard(dfs: dict[str, pd.DataFrame]) -> dict` to implement the user's request.

Your updated function must follow the same schema rules:
- Return ONLY valid Python code inside a ```python ... ``` block. No other text.
- Maintain the tabbed structure: `summary_strip`, `tabs`, and `data[tabName]` containing `kpis`, `overview_table`, `top_panels`, and `bottom_panels`.
- Convert all numpy types (int64, float64) to python standard types using `.item()`, `float()`, `int()`, etc.
- Handle missing values gracefully.
- Rule 10 (Portfolio/Tab Integrity): Every portfolio tab under an account MUST have an entry in the returned `data` dictionary, even if there are no corresponding rows in the metrics sheets (e.g., 'DeliveryStatusDashboardMaster') due to time-period filtering. For portfolios with no data for the filtered duration, return default values rather than leaving the portfolio key out of `data`.
"""

_CORRECT_CODE_SYSTEM = """
You are an expert data scientist. You wrote a Python function `build_dashboard` that failed with a runtime error or JSON serialization error.
Here is:
1. The dataset schema.
2. The code you wrote.
3. The execution traceback / error message.

Identify the bug, fix it, and return the corrected Python function `build_dashboard(dfs: dict[str, pd.DataFrame]) -> dict` returning the tabbed DeliveryOS-style dashboard schema.

Return ONLY valid Python code inside a ```python ... ``` block. No other text.
Ensure all numpy types are coerced to standard python types.
"""

# ── API Methods ───────────────────────────────────────────────────────────────

def generate_initial_dashboard_code(schema_info: str) -> str:
    llm = _llm()
    resp = llm.invoke([
        SystemMessage(content=_INITIAL_CODE_SYSTEM),
        HumanMessage(content=f"Dataset Schema:\n{schema_info}"),
    ])
    return _text(resp.content).strip()

def refine_dashboard_code(current_code: str, user_request: str, schema_info: str) -> str:
    llm = _llm()
    resp = llm.invoke([
        SystemMessage(content=_REFINE_CODE_SYSTEM),
        HumanMessage(content=f"Schema:\n{schema_info}\n\nCurrent Code:\n{current_code}\n\nUser Request: {user_request}"),
    ])
    return _text(resp.content).strip()

def self_correct_dashboard_code(code: str, error_msg: str, schema_info: str) -> str:
    llm = _llm()
    resp = llm.invoke([
        SystemMessage(content=_CORRECT_CODE_SYSTEM),
        HumanMessage(content=f"Schema:\n{schema_info}\n\nFaulty Code:\n{code}\n\nTraceback/Error:\n{error_msg}"),
    ])
    return _text(resp.content).strip()

# ── Safe Execution ────────────────────────────────────────────────────────────

def sanitize_json_obj(obj):
    import math
    import numpy as np
    if isinstance(obj, dict):
        return {k: sanitize_json_obj(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [sanitize_json_obj(x) for x in obj]
    elif isinstance(obj, float):
        if math.isnan(obj) or math.isinf(obj):
            return 0
        return obj
    elif isinstance(obj, np.generic):
        val = obj.item()
        if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
            return 0
        return val
    try:
        if pd.isna(obj):
            return 0
    except Exception:
        pass
    return obj


def execute_dashboard_code(code: str, dfs: dict[str, pd.DataFrame]) -> dict:
    # Extract code between ```python and ```
    clean_code = code
    if "```python" in code:
        clean_code = code.split("```python")[1].split("```")[0]
    elif "```" in code:
        clean_code = code.split("```")[1].split("```")[0]
    
    clean_code = clean_code.strip()
    
    # Prepare namespace
    import pandas as pd
    import numpy as np
    
    namespace = {
        "pd": pd,
        "np": np,
    }
    
    # Execute code
    exec(clean_code, namespace)
    
    if "build_dashboard" not in namespace:
        raise ValueError("Function 'build_dashboard' not found in generated code.")
        
    dashboard_func = namespace["build_dashboard"]
    result = dashboard_func(dfs)
    return sanitize_json_obj(result)

def run_code_with_retry(code: str, dfs: dict[str, pd.DataFrame], schema_info: str, max_retries: int = 2) -> tuple[dict, str]:
    current_code = code
    for attempt in range(max_retries + 1):
        try:
            result = execute_dashboard_code(current_code, dfs)
            # Dry-run JSON serialization to catch numpy types or unserializable objects
            import json
            json.dumps(result)
            return result, current_code
        except Exception as e:
            if attempt == max_retries:
                raise e
            tb = traceback.format_exc()
            print(f"[Dynamic Engine] Attempt {attempt} failed: {e}\n{tb}")
            current_code = self_correct_dashboard_code(current_code, tb, schema_info)
    
    raise RuntimeError("Max retries reached without successful execution.")

# ── Helper: Schema Generator ──────────────────────────────────────────────────

def build_schema_description(dfs: dict[str, pd.DataFrame]) -> str:
    """Build a detailed markdown description of the dataset tables."""
    lines = []
    for name, df in dfs.items():
        lines.append(f"### Table: `{name}`")
        lines.append(f"- Shape: {df.shape[0]} rows, {df.shape[1]} columns")
        lines.append("- Columns & Sample Data (top 3 rows):")
        if df.empty:
            lines.append("  (Table is empty)")
        else:
            # Generate a summary markdown table or list of columns
            for col in df.columns:
                dtype = str(df[col].dtype)
                sample = df[col].dropna().head(3).tolist()
                lines.append(f"  * `{col}` ({dtype}): sample={sample}")
        lines.append("")
    return "\n".join(lines)
