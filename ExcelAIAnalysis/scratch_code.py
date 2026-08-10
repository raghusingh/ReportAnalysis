```python
import pandas as pd
import numpy as np
import datetime

def build_dashboard(dfs: dict[str, pd.DataFrame]) -> dict:
    """
    Consolidated view of delivery health, resource utilization, and sprint performance.
    Fixes indexing errors and ensures robust JSON serialization.
    """

    def to_json_val(val):
        """Helper to convert numpy/pandas types to JSON serializable Python types."""
        if pd.isna(val) or (isinstance(val, float) and np.isnan(val)):
            return None
        if isinstance(val, (np.integer, np.int64)):
            return int(val)
        if isinstance(val, (np.floating, np.float64, float)):
            return float(val)
        if isinstance(val, (np.bool_, bool)):
            return bool(val)
        if isinstance(val, (pd.Timestamp, datetime.datetime, datetime.date)):
            return str(val)
        if isinstance(val, (datetime.timedelta)):
            return str(val)
        if isinstance(val, (np.ndarray, pd.Series, pd.Index)):
            return [to_json_val(x) for x in val]
        return val

    def get_col(df, possible_names):
        """Case-insensitive column getter."""
        cols = df.columns
        for name in possible_names:
            for c in cols:
                if c.lower() == name.lower():
                    return c
        return None

    # Load DataFrames
    df_acc = dfs.get('Account Details', pd.DataFrame())
    df_team = dfs.get('DeliveryStatusDeliveryTeamCount', pd.DataFrame())
    df_dash = dfs.get('DeliveryStatusDashboardMaster', pd.DataFrame())
    df_dev = dfs.get('DeliveryStatusDeliveryDevelopme', pd.DataFrame())
    df_auto = dfs.get('DeliveryStatusDeliveryAutomatio', pd.DataFrame())
    df_qual = dfs.get('DeliveryStatusDeliveryQualityMa', pd.DataFrame())

    id_col = "DeliveryStatusPortfolioProjectMasterId"
    acc_col = get_col(df_acc, ['Account', 'Client', 'Company']) or 'Account'
    port_col = get_col(df_acc, ['PortfolioName', 'Portfolio']) or 'PortfolioName'
    sub_proj_col = get_col(df_acc, ['SubProjectName', 'Project']) or 'SubProjectName'

    # Determine Accounts
    if not df_acc.empty and acc_col in df_acc.columns:
        accounts = sorted(df_acc[acc_col].dropna().unique().tolist())
        mapping = df_acc[[id_col, acc_col, port_col, sub_proj_col]].drop_duplicates()
    else:
        accounts = ["No Data Found"]
        mapping = pd.DataFrame(columns=[id_col, acc_col, port_col, sub_proj_col])

    def sort_periods(period_list):
        if not period_list:
            return []
        def key_func(x):
            try:
                parts = str(x).split('-')
                months = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"]
                m = months.index(parts[0].upper()) if parts[0].upper() in months else 0
                y = int(parts[1]) if len(parts) > 1 else 0
                h = parts[2] if len(parts) > 2 else ""
                return (y, m, h)
            except:
                return (0, 0, str(x))
        return sorted(list(set(period_list)), key=key_func)

    dashboard = {
        "title": "DeliveryOS Project Performance Dashboard",
        "summary": "Consolidated view of delivery health, resource utilization, and sprint performance across portfolios.",
        "accounts": accounts,
        "account_data": {}
    }

    for acc_name in accounts:
        acc_df_map = mapping[mapping[acc_col] == acc_name]
        if acc_df_map.empty:
            dashboard["account_data"][acc_name] = {"summary_strip": [], "tabs": [], "data": {}}
            continue

        portfolios = sorted(acc_df_map[port_col].dropna().unique().tolist())
        acc_ids = acc_df_map[id_col].unique()
        
        # Aggregate Account Metrics
        latest_team_rows = df_team[df_team[id_col].isin(acc_ids)]
        total_hc = to_json_val(latest_team_rows.sort_values('UpdatedOn').tail(20)['Total'].sum()) if not latest_team_rows.empty else 0
        
        avg_vel = df_dev[df_dev[id_col].isin(acc_ids)]['SprintVelocity'].mean(skipna=True)
        avg_vel_str = f"{round(avg_vel, 1)}%" if not pd.isna(avg_vel) else "N/A"
        
        total_defects = to_json_val(df_qual[df_qual[id_col].isin(acc_ids)]['TotalLoggedDefects'].sum())
        
        health_counts = df_dash[df_dash[id_col].isin(acc_ids)]['Status'].value_counts(normalize=True)
        green_pct = f"{round(health_counts.get('Green', 0) * 100)}% Green"

        dashboard["account_data"][acc_name] = {
            "summary_strip": [
                { "label": "Portfolios", "value": str(len(portfolios)) },
                { "label": "Total Headcount", "value": f"{total_hc or 0:,}" },
                { "label": "Avg Velocity", "value": avg_vel_str },
                { "label": "Delivery Health", "value": green_pct },
                { "label": "Logged Defects", "value": str(total_defects or 0) }
            ],
            "tabs": portfolios,
            "data": {}
        }

        for port_name in portfolios:
            port_map_subset = acc_df_map[acc_df_map[port_col] == port_name]
            port_ids = port_map_subset[id_col].unique()
            port_sub_projects = port_map_subset[sub_proj_col].unique()
            
            p_team = df_team[df_team[id_col].isin(port_ids)]
            p_dash = df_dash[df_dash[id_col].isin(port_ids)]
            p_dev = df_dev[df_dev[id_col].isin(port_ids)]
            p_auto = df_auto[df_auto[id_col].isin(port_ids)]
            p_qual = df_qual[df_qual[id_col].isin(port_ids)]

            # KPIs
            periods = sort_periods(p_team['Period'].unique().tolist()) if not p_team.empty else []
            latest_period = periods[-1] if periods else None
            p_team_latest = p_team[p_team['Period'] == latest_period] if latest_period else pd.DataFrame()
            
            onsite = p_team_latest['Onsite'].sum() if 'Onsite' in p_team_latest.columns else 0
            offshore = p_team_latest['Offshore'].sum() if 'Offshore' in p_team_latest.columns else 0
            total_p_hc = onsite + offshore
            
            port_vel = p_dev['SprintVelocity'].mean(skipna=True)
            port_defects = p_qual['TotalLoggedDefects'].sum()
            port_auto = p_auto['AutomationPercentage'].mean(skipna=True)

            kpis = [
                { "label": "Onsite", "value": str(int(onsite)), "subtext": f"{round(onsite/total_p_hc*100 if total_p_hc > 0 else 0)}% of team" },
                { "label": "Offshore", "value": str(int(offshore)), "subtext": f"{round(offshore/total_p_hc*100 if total_p_hc > 0 else 0)}% of team" },
                { "label": "Total HC", "value": str(int(total_p_hc)), "subtext": "Active resources" },
                { "label": "Sprint Velocity", "value": f"{round(port_vel, 1)}%" if not pd.isna(port_vel) else "N/A", "subtext": "Avg velocity" },
                { "label": "Defects", "value": str(int(port_defects or 0)), "subtext": "Total logged" },
                { "label": "Automation", "value": f"{round(port_auto, 1)}%" if not pd.isna(port_auto) else "N/A", "subtext": "Coverage %" }
            ]

            rows = []
            for sp in port_sub_projects:
                sp_match = port_map_subset[port_map_subset[sub_proj_col] == sp]
                if sp_match.empty:
                    continue
                sp_id = sp_match[id_col].iloc[0]
                sp_status = p_dash[p_dash[id_col] == sp_id].sort_values('UpdatedOn', ascending=False).head(1)
                
                if not sp_status.empty:
                    row_data = {
                        "Project": sp,
                        "Delivery": sp_status['DeliveryStatus'].iloc[0],
                        "Quality": sp_status['QualityStatus'].iloc[0],
                        "Financials": sp_status['FinancialsStatus'].iloc[0],
                        "Status": sp_status['Status'].iloc[0],
                        "Remarks": sp_status['Remarks'].iloc[0] if 'Remarks' in sp_status.columns else ""
                    }
                    rows.append({
                        "cells": {k: to_json_val(v) for k, v in row_data.items()},
                        "status_col": "Status",
                        "status_val": to_json_val(row_data["Status"])
                    })
                else:
                    rows.append({
                        "cells": {"Project": sp, "Delivery": "N/A", "Quality": "N/A", "Financials": "N/A", "Status": "N/A", "Remarks": "No data"},
                        "status_col": "Status",
                        "status_val": "N/A"
                    })

            # Trend Charts
            v_grp = p_dev.groupby('Period')['SprintVelocity'].mean().reset_index() if not p_dev.empty else pd.DataFrame(columns=['Period', 'SprintVelocity'])
            v_pers = sort_periods(v_grp['Period'].tolist())
            v_grp = v_grp.set_index('Period').loc[v_pers].reset_index() if v_pers else v_grp

            d_grp = p_qual.groupby('Period')['TotalLoggedDefects'].sum().reset_index() if not p_qual.empty else pd.DataFrame(columns=['Period', 'TotalLoggedDefects'])
            d_pers = sort_periods(d_grp['Period'].tolist())
            d_grp = d_grp.set_index('Period').loc[d_pers].reset_index() if d_pers else d_grp

            top_panels = [
                {
                    "id": "sprint_velocity",
                    "title": "Sprint Velocity Trend",
                    "type": "chart",
                    "chart_type": "line",
                    "data": {
                        "labels": [str(x) for x in v_grp['Period']],
                        "datasets": [{ "label": "Avg Velocity %", "data": [to_json_val(x) for x in v_grp['SprintVelocity']] }]
                    }
                },
                {
                    "id": "defect_tracking",
                    "title": "Defect Tracking Trend",
                    "type": "chart",
                    "chart_type": "bar",
                    "data": {
                        "labels": [str(x) for x in d_grp['Period']],
                        "datasets": [{ "label": "Logged Defects", "data": [to_json_val(x) for x in d_grp['TotalLoggedDefects']] }]
                    }
                }
            ]

            health_mix = p_dash['Status'].value_counts()
            bottom_panels = [
                {
                    "id": "resource_mix",
                    "title": "Resource Allocation",
                    "type": "chart",
                    "chart_type": "pie",
                    "data": {
                        "labels": ["Onsite", "Offshore"],
                        "datasets": [{ "label": "Headcount", "data": [int(onsite), int(offshore)] }]
                    }
                },
                {
                    "id": "health_mix",
                    "title": "Portfolio Health Mix",
                    "type": "chart",
                    "chart_type": "doughnut",
                    "data": {
                        "labels": [str(x) for x in health_mix.index],
                        "datasets": [{ "label": "Projects", "data": [to_json_val(x) for x in health_mix.values] }]
                    }
                }
            ]

            dashboard["account_data"][acc_name]["data"][port_name] = {
                "kpis": kpis,
                "overview_table": {
                    "title": f"{port_name} Project Status Overview",
                    "columns": ["Project", "Delivery", "Quality", "Financials", "Status", "Remarks"],
                    "rows": rows
                },
                "top_panels": top_panels,
                "bottom_panels": bottom_panels
            }

    return dashboard
```