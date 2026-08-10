import { useState, useEffect } from "react";
import { useDynamicStore } from "../stores/dynamicStore";
import { ChartRenderer } from "./ChartRenderer";

const CHART_OPTIONS = [
  { label: "Bar", value: "bar" },
  { label: "Line", value: "line" },
  { label: "Area", value: "area" },
  { label: "Pie", value: "pie" },
  { label: "Donut", value: "donut" },
  { label: "Radar", value: "radar" },
];

function StatusDot({ status }: { status: string }) {
  const clean = status ? status.trim().toLowerCase() : "";
  const map: Record<string, { bg: string; fg: string; label: string }> = {
    green:  { bg: "#dcfce7", fg: "#15803d", label: "G" },
    amber:  { bg: "#fef3c7", fg: "#b45309", label: "A" },
    yellow: { bg: "#fef3c7", fg: "#b45309", label: "Y" },
    red:    { bg: "#fee2e2", fg: "#dc2626", label: "R" },
    active: { bg: "#eff6ff", fg: "#2563eb", label: "Act" },
    done:   { bg: "#dcfce7", fg: "#15803d", label: "D" },
  };
  const style = map[clean] || { bg: "#f1f5f9", fg: "#475569", label: status ? status[0].toUpperCase() : "—" };
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center",
      width: 26, height: 26, borderRadius: "50%", background: style.bg, color: style.fg,
      fontSize: 9, fontWeight: 700
    }}>{style.label}</span>
  );
}

export function DynamicDashboard() {
  const { dynamicData, account, activeTab, setActiveTab, setChartTypeDirect, removePanelDirect, selectedPeriod } = useDynamicStore();
  const [selectedRow, setSelectedRow] = useState<string>("All");

  // Reset selectedRow when activeTab changes
  useEffect(() => {
    setSelectedRow("All");
  }, [activeTab]);

  if (!dynamicData) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
        Upload a dataset file to generate a dynamic report.
      </div>
    );
  }

  const currentAccount = (dynamicData.account_data && account && dynamicData.account_data[account])
    ? dynamicData.account_data[account]
    : null;

  const summary_strip = currentAccount?.summary_strip ?? dynamicData.summary_strip ?? [];
  const tabs = currentAccount?.tabs ?? dynamicData.tabs ?? Object.keys(currentAccount?.data || dynamicData.data || {});
  const data = currentAccount?.data ?? dynamicData.data ?? {};
  const tabData = activeTab ? data[activeTab] : null;

  let filteredOverviewTable = tabData?.overview_table;
  let filteredTopPanels = tabData?.top_panels ?? [];
  let filteredBottomPanels = tabData?.bottom_panels ?? [];

  // Filter by selectedPeriod dropdown
  if (tabData && selectedPeriod !== "All") {
    // 1. Filter overview table rows if a period column is present
    if (filteredOverviewTable && filteredOverviewTable.columns && filteredOverviewTable.rows) {
      const periodCol = filteredOverviewTable.columns.find((c: string) => {
        const cl = c.toLowerCase();
        return cl === "period" || cl === "month" || cl === "duration" || cl === "quarter";
      });
      if (periodCol) {
        filteredOverviewTable = {
          ...filteredOverviewTable,
          rows: filteredOverviewTable.rows.filter((r: any) => String(r.cells[periodCol]).toLowerCase() === selectedPeriod.toLowerCase())
        };
      }
    }

    // 2. Filter chart panels data points to only include the matching period label
    const filterPanelByPeriod = (panel: any) => {
      if (panel.type !== "chart" || !panel.data || !panel.data.labels) return panel;
      const labels = panel.data.labels || [];
      const datasets = panel.data.datasets || [];
      
      const idx = labels.findIndex((l: string) => String(l).toLowerCase() === selectedPeriod.toLowerCase());
      if (idx === -1) return panel;
      
      return {
        ...panel,
        data: {
          ...panel.data,
          labels: [labels[idx]],
          datasets: datasets.map((ds: any) => ({
            ...ds,
            data: [ds.data[idx]]
          }))
        }
      };
    };
    filteredTopPanels = filteredTopPanels.map(filterPanelByPeriod);
    filteredBottomPanels = filteredBottomPanels.map(filterPanelByPeriod);
  }

  if (tabData && selectedRow !== "All" && tabData.overview_table && tabData.overview_table.columns && tabData.overview_table.columns.length > 0) {
    const firstCol = tabData.overview_table.columns[0];

    // 1. Filter overview table rows
    if (tabData.overview_table.rows) {
      filteredOverviewTable = {
        ...tabData.overview_table,
        rows: tabData.overview_table.rows.filter((r: any) => String(r.cells[firstCol]) === selectedRow)
      };
    }

    // 2. Filter panels
    const filterPanel = (panel: any) => {
      if (panel.type !== "chart" || !panel.data) return panel;

      const labels = panel.data.labels || [];
      const datasets = panel.data.datasets || [];

      // Case A: The chart labels are the project/entity names (comparison chart)
      const labelIdx = labels.findIndex((l: string) => String(l).toLowerCase() === selectedRow.toLowerCase());
      if (labelIdx !== -1) {
        return {
          ...panel,
          data: {
            ...panel.data,
            labels: [labels[labelIdx]],
            datasets: datasets.map((ds: any) => ({
              ...ds,
              data: [ds.data[labelIdx]]
            }))
          }
        };
      }

      // Case B: The datasets are per-project (e.g. multiple lines, one for each project)
      const matchedDatasets = datasets.filter((ds: any) =>
        String(ds.label).toLowerCase().includes(selectedRow.toLowerCase()) ||
        selectedRow.toLowerCase().includes(String(ds.label).toLowerCase())
      );
      if (matchedDatasets.length > 0) {
        return {
          ...panel,
          data: {
            ...panel.data,
            datasets: matchedDatasets
          }
        };
      }

      return panel;
    };

    filteredTopPanels = filteredTopPanels.map(filterPanel);
    filteredBottomPanels = filteredBottomPanels.map(filterPanel);
  }

  const renderPanel = (panel: any) => {
    return (
      <div
        className="card"
        key={panel.id}
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Panel Header */}
        <div
          style={{
            padding: "8px 12px",
            borderBottom: "1px solid var(--border-light)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "var(--bg-surface)",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-primary)" }}>
            {panel.title}
          </div>
          <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
            {panel.type === "chart" && (
              <select
                value={panel.chart_type || "bar"}
                onChange={(e) => setChartTypeDirect(panel.id, e.target.value)}
                style={{
                  fontSize: 9,
                  padding: "2px 6px",
                  borderRadius: 5,
                  cursor: "pointer",
                  border: "1px solid var(--border)",
                  background: "var(--bg-card)",
                  color: "var(--text-primary)",
                  fontWeight: 600,
                  fontFamily: "inherit",
                }}
              >
                {CHART_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
            <button
              onClick={() => removePanelDirect(panel.id)}
              style={{
                fontSize: 9,
                padding: "2px 6px",
                borderRadius: 5,
                cursor: "pointer",
                border: "1px solid var(--border)",
                background: "var(--bg-card)",
                color: "var(--text-muted)",
                fontWeight: 600,
                fontFamily: "inherit",
              }}
            >
              ✕ Hide
            </button>
          </div>
        </div>

        {/* Panel Content */}
        <div style={{ padding: "12px 14px", flex: 1 }}>
          {panel.type === "chart" && panel.data ? (
            <ChartRenderer
              chart={{
                title: panel.title,
                chart_type: panel.chart_type || "bar",
                labels: panel.data.labels || [],
                datasets: panel.data.datasets || [],
              }}
              height={175}
            />
          ) : panel.type === "table" && panel.columns && panel.rows ? (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                <thead>
                  <tr>
                    {panel.columns.map((c: string) => (
                      <th
                        key={c}
                        style={{
                          padding: "6px 8px",
                          textAlign: "left",
                          fontSize: 9,
                          fontWeight: 700,
                          color: "var(--text-muted)",
                          textTransform: "uppercase",
                          letterSpacing: ".05em",
                          background: "var(--bg-surface)",
                          borderBottom: "1px solid var(--border)",
                        }}
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {panel.rows.map((row: any, idx: number) => (
                    <tr
                      key={idx}
                      style={{
                        background: idx % 2 === 0 ? "var(--bg-card)" : "var(--bg-surface)",
                      }}
                    >
                      {panel.columns!.map((col: string) => (
                        <td
                          key={col}
                          style={{
                            padding: "7px 8px",
                            color: "var(--text-primary)",
                            borderBottom: "1px solid var(--border-light)",
                          }}
                        >
                          {row[col] !== null && row[col] !== undefined
                            ? String(row[col])
                            : "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ color: "var(--text-muted)", fontSize: 11, textAlign: "center", padding: 20 }}>
              No content available
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {/* Summary Strip (Solid color top banner) */}
      {summary_strip && summary_strip.length > 0 && (
        <div
          style={{
            background: "var(--accent)",
            display: "flex",
            flexShrink: 0,
            overflowX: "auto",
            borderRadius: 0,
            marginLeft: "-22px",
            marginRight: "-22px",
            marginTop: "-18px",
            marginBottom: 14,
            boxShadow: "var(--shadow-sm)",
          }}
        >
          {summary_strip.map((item, i, arr) => (
            <div
              key={item.label}
              style={{
                padding: "9px 22px",
                textAlign: "center",
                flex: 1,
                borderRight: i < arr.length - 1 ? "1px solid rgba(255,255,255,.18)" : "none",
                whiteSpace: "nowrap",
              }}
            >
              <div style={{ fontSize: 17, fontWeight: 700, color: "#fff", lineHeight: 1 }}>
                {item.value}
              </div>
              <div
                style={{
                  fontSize: 9,
                  color: "rgba(255,255,255,.72)",
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                  marginTop: 3,
                }}
              >
                {item.label}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dynamic Tabs Navigation */}
      {tabs && tabs.length > 0 && (
        <nav
          style={{
            background: "var(--bg-card)",
            borderBottom: "1px solid var(--border)",
            padding: "0 10px",
            display: "flex",
            gap: 0,
            overflowX: "auto",
            flexShrink: 0,
            borderRadius: 8,
            marginBottom: 14,
            boxShadow: "var(--shadow-sm)",
          }}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                style={{
                  padding: "11px 18px",
                  border: "none",
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: active ? 600 : 400,
                  color: active ? "var(--accent)" : "var(--text-secondary)",
                  borderBottom: active ? `2.5px solid var(--accent)` : "2.5px solid transparent",
                  background: "transparent",
                  fontFamily: "inherit",
                  whiteSpace: "nowrap",
                  transition: "color .15s",
                }}
              >
                {tab}
              </button>
            );
          })}
        </nav>
      )}

           {/* Render Selected Tab content */}
      {tabData ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

          {/* Dynamic Entity Selector Bar */}
          {(() => {
            const table = tabData.overview_table;
            if (!table || !table.columns || table.columns.length === 0 || !table.rows) return null;
            const firstCol = table.columns[0];
            const uniqueVals = Array.from(new Set(table.rows.map((r: any) => String(r.cells[firstCol]))));
            return (
              <div style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border)",
                padding: "10px 18px",
                display: "flex",
                alignItems: "center",
                gap: 12,
                borderRadius: 8,
                boxShadow: "var(--shadow-sm)",
              }}>
                <span style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em" }}>
                  Select {firstCol}:
                </span>
                <select
                  value={selectedRow}
                  onChange={(e) => setSelectedRow(e.target.value)}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 6,
                    border: "1px solid var(--border)",
                    background: "var(--bg-surface)",
                    color: "var(--text-primary)",
                    cursor: "pointer",
                    fontSize: 11,
                    fontWeight: 600,
                    fontFamily: "inherit",
                    outline: "none",
                  }}
                >
                  <option value="All">All {firstCol}s</option>
                  {uniqueVals.map((val: any) => (
                    <option key={val} value={val}>{val}</option>
                  ))}
                </select>
              </div>
            );
          })()}

          {/* Tab Specific KPIs Grid */}
          {tabData.kpis && tabData.kpis.length > 0 && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(auto-fit, minmax(180px, 1fr))`,
                gap: 14,
              }}
            >
              {tabData.kpis.map((kpi: any) => (
                <div
                  className="card"
                  key={kpi.label}
                  style={{
                    padding: "12px 14px",
                    textAlign: "center",
                    background: "var(--bg-card)",
                    border: "1px solid var(--border-light)",
                  }}
                >
                  <div style={{ fontSize: 18, fontWeight: 700, color: "var(--accent-text)", lineHeight: 1 }}>
                    {kpi.value}
                  </div>
                  <div
                    style={{
                      fontSize: 9,
                      color: "var(--text-muted)",
                      textTransform: "uppercase",
                      letterSpacing: ".05em",
                      marginTop: 4,
                      fontWeight: 600,
                    }}
                  >
                    {kpi.label}
                  </div>
                  {kpi.subtext && (
                    <div style={{ fontSize: 9, color: "var(--text-secondary)", marginTop: 2 }}>
                      {kpi.subtext}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Tab Overview / RAG Table */}
          {filteredOverviewTable && filteredOverviewTable.columns && filteredOverviewTable.columns.length > 0 && (
            <div className="card">
              <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--border-light)", background: "#fafcff" }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "#1a2433" }}>
                  {filteredOverviewTable.title || "Status Summary"}
                </div>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                  <thead>
                    <tr>
                      {filteredOverviewTable.columns.map((col: string, idx: number) => (
                        <th
                          key={col}
                          style={{
                            padding: "6px 12px",
                            textAlign: idx === 0 ? "left" : "center",
                            fontSize: 9,
                            fontWeight: 700,
                            color: "var(--text-muted)",
                            textTransform: "uppercase",
                            letterSpacing: ".05em",
                            background: "#f8fbff",
                            borderBottom: "1px solid var(--border)",
                          }}
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOverviewTable.rows.map((row: any, rIdx: number) => {
                      return (
                        <tr key={rIdx} style={{ borderBottom: "1px solid var(--border-light)" }}>
                          {filteredOverviewTable.columns.map((col: string, idx: number) => {
                            const val = row.cells[col];
                            const isRAG = val && ["green", "amber", "yellow", "red", "active", "done"].includes(String(val).trim().toLowerCase());
                            return (
                              <td
                                key={col}
                                style={{
                                  padding: "8px 12px",
                                  textAlign: idx === 0 ? "left" : "center",
                                  fontWeight: idx === 0 ? 500 : 400,
                                  color: "var(--text-primary)",
                                  borderBottom: "1px solid var(--border-light)",
                                }}
                              >
                                {isRAG ? (
                                  <StatusDot status={String(val)} />
                                ) : val !== null && val !== undefined ? (
                                  String(val)
                                ) : (
                                  "—"
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Top Row Panels (3-Column Grid) */}
          {filteredTopPanels && filteredTopPanels.length > 0 && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${Math.min(filteredTopPanels.length, 3)}, 1fr)`,
                gap: 14,
              }}
            >
              {filteredTopPanels.map(renderPanel)}
            </div>
          )}

          {/* Bottom Row Panels (2-Column Grid) */}
          {filteredBottomPanels && filteredBottomPanels.length > 0 && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${Math.min(filteredBottomPanels.length, 2)}, 1fr)`,
                gap: 14,
              }}
            >
              {filteredBottomPanels.map(renderPanel)}
            </div>
          )}

        </div>
      ) : (
        <div style={{ padding: 40, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
          No dashboard data available for the active tab.
        </div>
      )}
    </div>
  );
}
