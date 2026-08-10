import { useState, useEffect } from "react";
import { useDashboardStore } from "./stores/dashboardStore";
import { useAuthStore }      from "./stores/authStore";
import { useDynamicStore }   from "./stores/dynamicStore";
import { Dashboard }         from "./components/Dashboard";
import { DataChatPanel }     from "./components/DataChatPanel";
import { LoginScreen }       from "./components/LoginScreen";
import { DataSourceScreen }  from "./components/DataSourceScreen";
import { DynamicDashboard }  from "./components/DynamicDashboard";
import { DynamicSmartChatPanel } from "./components/DynamicSmartChatPanel";
import { DynamicUploadZone } from "./components/DynamicUploadZone";
import { apiLogout, API }    from "./hooks/Useapi";
import "./index.css";

// ── Per-account accent colours ────────────────────────────────────────────
const ACCENT: Record<string, string> = {
  BrightSpeed: "#2563eb", NCC: "#7c3aed", Convergence: "#0891b2",
  Deloitte: "#059669",    Coinstar: "#d97706", Verizon: "#dc2626",
  Liberty: "#db2777",     Western: "#475569",
};

type View  = "dashboard" | "chat";
type Theme = "light"     | "dark";

function ThemeToggle({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  return (
    <button onClick={onToggle}
      title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
      style={{
        padding: "5px 10px", borderRadius: 8,
        border: "1px solid var(--border)", background: "var(--bg-surface)",
        color: "var(--text-secondary)", cursor: "pointer",
        fontSize: 15, lineHeight: 1, transition: "all .15s",
      }}>
      {theme === "light" ? "🌙" : "☀️"}
    </button>
  );
}

export default function App() {
  const { sessionId, user, clearSession } = useAuthStore();
  const {
    loaded,
    data,
    account, setAccount,
    portfolio, setPortfolio,
    misProject, setMisProject,
    subProjectName, setSubProjectName,
    selectedPeriod, setSelectedPeriod,
  } = useDashboardStore();

  const { dynamicLoaded, dynamicData, loadStatus, account: dynamicAccount, setAccount: setDynamicAccount, selectedPeriod: dynamicSelectedPeriod, setSelectedPeriod: setDynamicSelectedPeriod, activeTab: dynamicActiveTab } = useDynamicStore();
  const dynamicAccounts = dynamicData?.accounts || (dynamicData?.account_data ? Object.keys(dynamicData.account_data) : []);

  const [view,  setView]  = useState<View>("dashboard");
  const [theme, setTheme] = useState<Theme>("light");
  const [mode,  setMode]  = useState<"standard" | "dynamic">("standard");
  const [chatExpanded, setChatExpanded] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", "light");
    loadStatus();
  }, []);

  const toggleTheme = () =>
    setTheme(t => {
      const next = t === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      return next;
    });

  const handleLogout = () => {
    apiLogout().catch(() => {});
    useDashboardStore.getState().clearDashboardState();
    useDynamicStore.getState().clearDynamicState();
    clearSession();
  };

  // 1. Not logged in → show login
  if (!sessionId || !user) return <LoginScreen />;

  // ── Derived values (Standard Mode) ──────────────────────────────────────
  const accent     = account ? ACCENT[account] || "var(--accent)" : "var(--accent)";
  const accounts   = data ? Object.keys(data) : [];
  const portfolios = account && data[account] ? Object.keys(data[account]) : [];
  const accData    = account ? data[account] ?? {} : {};

  const totalOn  = Object.values(accData).reduce((s, p) => s + p.onsite,   0);
  const totalOff = Object.values(accData).reduce((s, p) => s + p.offshore, 0);
  const totalHC  = Object.values(accData).reduce((s, p) => s + p.total,    0);
  const vels     = Object.values(accData)
    .map(p => p.avg_velocity).filter(Boolean) as number[];
  const avgVel   = vels.length
    ? (vels.reduce((a, b) => a + b, 0) / vels.length).toFixed(1)
    : "N/A";
  const ratio    = totalHC
    ? `${Math.round(totalOn / totalHC * 100)}% / ${Math.round(totalOff / totalHC * 100)}%`
    : "—";

  // Dynamic projects count
  const allProjects = Object.values(accData).flatMap(p => p.sub_rag?.map(s => s.name) ?? []);
  const uniqueProjectsCount = Array.from(new Set(allProjects)).filter(Boolean).length;

  // Dynamic periods range
  const allPeriods = Object.values(accData).flatMap(p => p.vel_trend?.map(v => v.period) ?? []);
  const periodMonths = Array.from(new Set(allPeriods.map(p => p.split("-")[0]))).filter(Boolean);
  const periodRangeMonths = periodMonths.length > 0
    ? `${periodMonths[0]} - ${periodMonths[periodMonths.length - 1]}`
    : "Aug - Jan";

  const monthToQuarter: Record<string, string> = {
    JAN: "Q1", FEB: "Q1", MAR: "Q1",
    APR: "Q2", MAY: "Q2", JUN: "Q2",
    JUL: "Q3", AUG: "Q3", SEP: "Q3",
    OCT: "Q4", NOV: "Q4", DEC: "Q4"
  };
  const uniqueQuarters = Array.from(new Set(periodMonths.map(m => monthToQuarter[m.toUpperCase()]).filter(Boolean)));
  const periodRangeQuarters = uniqueQuarters.length > 0
    ? `${uniqueQuarters.length} Quarter${uniqueQuarters.length > 1 ? "s" : ""}`
    : "2 Quarters";

  // Calculate available periods for dynamic mode
  const dynamicPeriods: string[] = [];
  if (mode === "dynamic" && dynamicData) {
    const acc = dynamicAccount;
    const accData = dynamicData.account_data && acc ? dynamicData.account_data[acc] : dynamicData;
    const tabData = dynamicActiveTab ? accData?.data?.[dynamicActiveTab] : null;
    
    const labelsSet = new Set<string>();
    const panelsList = [...(tabData?.top_panels || []), ...(tabData?.bottom_panels || [])];
    panelsList.forEach((p: any) => {
      if (p.type === "chart" && p.data && p.data.labels) {
        p.data.labels.forEach((l: any) => {
          const labelStr = String(l).toUpperCase();
          const hasMonths = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"].some(m => labelStr.includes(m));
          const hasQuarter = ["Q1", "Q2", "Q3", "Q4"].some(q => labelStr.includes(q));
          if (hasMonths || hasQuarter || labelStr.includes("-H1") || labelStr.includes("-H2")) {
            labelsSet.add(String(l));
          }
        });
      }
    });
    if (tabData?.overview_table && tabData.overview_table.columns && tabData.overview_table.rows) {
      const periodCol = tabData.overview_table.columns.find((c: string) => {
        const cl = c.toLowerCase();
        return cl === "period" || cl === "month" || cl === "duration" || cl === "quarter";
      });
      if (periodCol) {
        tabData.overview_table.rows.forEach((r: any) => {
          const val = r.cells[periodCol];
          if (val) labelsSet.add(String(val));
        });
      }
    }
    dynamicPeriods.push(...Array.from(labelsSet).sort((a, b) => a.localeCompare(b)));
  }

  return (
    <div style={{
      height: "100vh", overflow: "hidden", background: "var(--bg-page)",
      display: "flex", flexDirection: "column", color: "var(--text-primary)",
    }}>

      {/* ── Topbar ─────────────────────────────────────────────────────── */}
      <header style={{
        background: "var(--bg-card)",
        borderBottom: "1px solid var(--border)",
        padding: "0 22px",
        display: "flex", alignItems: "center", gap: 12,
        height: 52, position: "sticky", top: 0, zIndex: 100,
        boxShadow: "var(--shadow-sm)",
      }}>
        {/* Logo */}
        <div style={{
          fontWeight: 700, fontSize: 17, color: "var(--text-primary)",
          letterSpacing: "-.4px", whiteSpace: "nowrap",
        }}>
          Data<span style={{ color: mode === "dynamic" ? "var(--accent)" : accent }}> Analysis</span>
        </div>

        {/* Mode Selector Tab */}
        <div style={{
          display: "flex", background: "var(--bg-surface)",
          borderRadius: 8, padding: 3, border: "1px solid var(--border)",
          marginLeft: 18,
        }}>
          {(["standard", "dynamic"] as const).map(m => (
            <button key={m} onClick={() => setMode(m)} style={{
              padding: "5px 13px", borderRadius: 6, border: "none",
              cursor: "pointer", fontSize: 11, fontWeight: 600,
              fontFamily: "inherit", whiteSpace: "nowrap",
              background: mode === m ? (mode === "dynamic" ? "var(--accent)" : accent) : "transparent",
              color:      mode === m ? "#fff" : "var(--text-muted)",
              boxShadow:  mode === m ? "var(--shadow-sm)" : "none",
              transition: "all .15s",
            }}>
              {m === "standard" ? "📊 DeliveryOS" : "✨ Universal AI"}
            </button>
          ))}
        </div>

        {/* Account Selector dropdown */}
        {mode === "standard" && loaded && accounts.length > 1 && (
          <div style={{ marginLeft: 16, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 500 }}>Account:</span>
            <select
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              style={{
                padding: "5px 12px",
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "var(--bg-surface)",
                color: "var(--text-primary)",
                cursor: "pointer",
                fontSize: 11,
                fontWeight: 600,
                fontFamily: "inherit",
                outline: "none",
                boxShadow: "var(--shadow-sm)",
                transition: "all .15s",
              }}
              onFocus={(e) => e.currentTarget.style.borderColor = accent}
              onBlur={(e) => e.currentTarget.style.borderColor = "var(--border)"}
            >
              {accounts.map(acc => (
                <option key={acc} value={acc}>{acc}</option>
              ))}
            </select>
          </div>
        )}

        {mode === "dynamic" && dynamicLoaded && dynamicAccounts.length > 1 && (
          <div style={{ marginLeft: 16, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 500 }}>Account:</span>
            <select
              value={dynamicAccount}
              onChange={(e) => setDynamicAccount(e.target.value)}
              style={{
                padding: "5px 12px",
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "var(--bg-surface)",
                color: "var(--text-primary)",
                cursor: "pointer",
                fontSize: 11,
                fontWeight: 600,
                fontFamily: "inherit",
                outline: "none",
                boxShadow: "var(--shadow-sm)",
                transition: "all .15s",
              }}
            >
              {dynamicAccounts.map(acc => (
                <option key={acc} value={acc}>{acc}</option>
              ))}
            </select>
          </div>
        )}


        {/* User info */}
        <div style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: 8 }}>
          👤 {user.full_name || user.username}
        </div>

        {/* View toggle - standard mode only */}
        {mode === "standard" && loaded && (
          <div style={{
            display: "flex", background: "var(--bg-surface)",
            borderRadius: 8, padding: 3, border: "1px solid var(--border)",
            marginLeft: "auto",
          }}>
            {(["dashboard", "chat"] as View[]).map(v => (
              <button key={v} onClick={() => setView(v)} style={{
                padding: "5px 13px", borderRadius: 6, border: "none",
                cursor: "pointer", fontSize: 11, fontWeight: 500,
                fontFamily: "inherit", whiteSpace: "nowrap",
                background: view === v ? "var(--bg-card)" : "transparent",
                color:      view === v ? "var(--text-primary)" : "var(--text-muted)",
                boxShadow:  view === v ? "var(--shadow-sm)" : "none",
                transition: "all .15s",
              }}>
                {v === "dashboard" ? "📊 Dashboard" : "💬 Data Chat"}
              </button>
            ))}
          </div>
        )}

        {/* Theme toggle */}
        <div style={{ marginLeft: (mode === "dynamic" || !loaded) ? "auto" : 8 }}>
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
        </div>

        {/* Logout */}
        <button onClick={handleLogout} style={{
          fontSize: 11, padding: "5px 10px", borderRadius: 7,
          border: "1px solid var(--border)", background: "var(--bg-surface)",
          color: "var(--text-secondary)", cursor: "pointer", fontFamily: "inherit",
          marginLeft: 8,
        }}>Sign out</button>

        {/* PPT download - standard mode only */}
        {mode === "standard" && loaded && (
          <a href={`${API}/ppt/${account}`}
            style={{
            fontSize: 11, padding: "5px 12px", borderRadius: 7,
            background: accent, color: "#fff",
            textDecoration: "none", fontWeight: 600, whiteSpace: "nowrap",
            marginLeft: 8,
          }}>
            ↓ PPT
          </a>
        )}

        {/* PDF download */}
        {((mode === "standard" && loaded) || (mode === "dynamic" && dynamicLoaded)) && (
          <button onClick={() => window.print()} style={{
            fontSize: 11, padding: "5px 12px", borderRadius: 7,
            background: mode === "standard" ? accent : "var(--accent)", color: "#fff",
            border: "none", fontWeight: 600, whiteSpace: "nowrap",
            marginLeft: 8, cursor: "pointer", fontFamily: "inherit",
          }}
          onMouseEnter={e => e.currentTarget.style.filter = "brightness(0.9)"}
          onMouseLeave={e => e.currentTarget.style.filter = "none"}>
            ↓ PDF
          </button>
        )}
      </header>

      {/* ── Mode rendering ────────────────────────────────────────────── */}
      {mode === "standard" ? (
        !loaded ? (
          <DataSourceScreen />
        ) : (
          <>
            {/* Account summary strip */}
            <div style={{
              background: accent, display: "flex", flexShrink: 0, overflowX: "auto",
            }}>
              {[
                ["Portfolios",   String(portfolios.length)],
                ["Onsite",       String(totalOn)],
                ["Offshore",     String(totalOff)],
                ["Total HC",     String(totalHC)],
                ["On/Off",       ratio],
                ["Avg Velocity", `${avgVel}%`],
              ].map(([lbl, val], i, arr) => (
                <div key={lbl} style={{
                  padding: "9px 22px", textAlign: "center", flex: 1,
                  borderRight: i < arr.length - 1
                    ? "1px solid rgba(255,255,255,.18)"
                    : "none",
                  whiteSpace: "nowrap",
                }}>
                  <div style={{ fontSize: 17, fontWeight: 700, color: "#fff", lineHeight: 1 }}>
                    {val}
                  </div>
                  <div style={{
                    fontSize: 9, color: "rgba(255,255,255,.72)",
                    textTransform: "uppercase", letterSpacing: ".06em", marginTop: 3,
                  }}>{lbl}</div>
                </div>
              ))}
            </div>

            {/* Portfolio tabs */}
            {view === "dashboard" && (
              <nav style={{
                background: "var(--bg-card)", borderBottom: "1px solid var(--border)",
                padding: "0 22px", display: "flex", gap: 0,
                overflowX: "auto", flexShrink: 0,
              }}>
                {portfolios.map(port => {
                  const active = portfolio === port;
                  return (
                    <button key={port} onClick={() => setPortfolio(port)} style={{
                      padding: "11px 16px", border: "none", cursor: "pointer",
                      fontSize: 12, fontWeight: active ? 600 : 400,
                      color:        active ? accent : "var(--text-secondary)",
                      borderBottom: active ? `2.5px solid ${accent}` : "2.5px solid transparent",
                      background:   "transparent", fontFamily: "inherit",
                      whiteSpace: "nowrap", transition: "color .15s",
                    }}>
                      {port}
                      <span style={{
                        marginLeft: 5, fontSize: 10, fontWeight: 600,
                        padding: "1px 6px", borderRadius: 10,
                        background: active ? accent : "var(--bg-surface)",
                        color:      active ? "#fff" : "var(--text-muted)",
                      }}>
                        {data[account]?.[port]?.sub_rag?.length ?? 0}
                      </span>
                    </button>
                  );
                })}
              </nav>
            )}

            {/* Project & Sub-project Selector Bar */}
            {view === "dashboard" && ((mode === "standard" && loaded) || (mode === "dynamic" && dynamicLoaded)) && (
              <div style={{
                background: "var(--bg-card)",
                borderBottom: "1px solid var(--border)",
                padding: "8px 22px",
                display: "flex",
                alignItems: "center",
                gap: 16,
                flexShrink: 0,
              }}>
                {mode === "standard" ? (
                  <>
                    {/* MisProject Selector */}
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em" }}>Project Code:</span>
                      <select
                        value={misProject}
                        onChange={(e) => setMisProject(e.target.value)}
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
                        <option value="All">All Projects</option>
                        {(data[account]?.[portfolio]?.sub_rag ?? []).map((sub: any) => (
                          <option key={sub.id} value={`PRO-${sub.id}`}>{`PRO-${sub.id}`}</option>
                        ))}
                      </select>
                    </div>

                    {/* Vertical Divider */}
                    <div style={{ width: 1, height: 16, background: "var(--border)" }} />

                    {/* SubProjectName Selector */}
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em" }}>Project Name:</span>
                      <select
                        value={subProjectName}
                        onChange={(e) => setSubProjectName(e.target.value)}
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
                        <option value="All">All Sub-Projects</option>
                        {(data[account]?.[portfolio]?.sub_rag ?? []).map((sub: any) => (
                          <option key={sub.name} value={sub.name}>{sub.name}</option>
                        ))}
                      </select>
                    </div>

                    {/* Vertical Divider */}
                    <div style={{ width: 1, height: 16, background: "var(--border)" }} />

                    {/* Period/Duration Selector */}
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em" }}>Duration:</span>
                      <select
                        value={selectedPeriod}
                        onChange={(e) => setSelectedPeriod(e.target.value)}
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
                        <option value="All">All Periods</option>
                        {[
                          "AUG-H1","AUG-H2","SEP-H1","SEP-H2","OCT-H1","OCT-H2",
                          "NOV-H1","NOV-H2","DEC-H1","DEC-H2","JAN-H1","JAN-H2"
                        ].map(p => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Dynamic Duration Selector */}
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 11, color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".05em" }}>Duration:</span>
                      {dynamicPeriods.length > 0 ? (
                        <select
                          value={dynamicSelectedPeriod}
                          onChange={(e) => setDynamicSelectedPeriod(e.target.value)}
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
                          <option value="All">All Periods</option>
                          {dynamicPeriods.map(p => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                      ) : (
                        <span style={{ fontSize: 11, color: "var(--text-muted)", fontStyle: "italic" }}>
                          No duration field detected in spreadsheet
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Main content */}
            <main style={{
              flex: 1, display: "grid",
              gridTemplateColumns: view === "chat" ? (chatExpanded ? "440px 1fr" : "1fr") : "1fr",
              gap: 0, overflow: "hidden", minHeight: 0, position: "relative",
            }}>
              {view === "dashboard" && (
                <div style={{ overflowY: "auto", padding: "18px 22px" }}>
                  <Dashboard />
                </div>
              )}
              {view === "chat" && (
                <>
                  {chatExpanded ? (
                    <div style={{
                      overflowY: "hidden", padding: "18px 0 18px 22px",
                      borderRight: "1px solid var(--border)",
                      display: "flex", flexDirection: "column",
                    }}>
                      <DataChatPanel onCollapse={() => setChatExpanded(false)} />
                    </div>
                  ) : (
                    /* Floating open button when collapsed */
                    <button onClick={() => setChatExpanded(true)} style={{
                      position: "absolute", left: 0, top: "50%", transform: "translateY(-50%)",
                      background: "var(--accent)", color: "#fff", border: "none",
                      borderRadius: "0 8px 8px 0", padding: "12px 6px 12px 8px", cursor: "pointer",
                      boxShadow: "2px 2px 8px rgba(0,0,0,.15)", zIndex: 90, display: "flex", flexDirection: "column",
                      alignItems: "center", gap: 6, fontSize: 10, fontWeight: 700, transition: "background .15s",
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = "var(--accent-hover, #1d4ed8)"}
                    onMouseLeave={e => e.currentTarget.style.background = "var(--accent)"}>
                      <span style={{ fontSize: 14 }}>💬</span>
                      <span style={{ writingMode: "vertical-rl", textTransform: "uppercase", letterSpacing: ".12em", fontSize: 8 }}>Open Chat</span>
                    </button>
                  )}
                  <div style={{ overflowY: "auto", padding: "18px 22px 18px 18px" }}>
                    <Dashboard />
                  </div>
                </>
              )}
            </main>
          </>
        )
      ) : (
        !dynamicLoaded ? (
          <DynamicUploadZone />
        ) : (
          <main style={{
            flex: 1, display: "grid",
            gridTemplateColumns: chatExpanded ? "440px 1fr" : "1fr",
            gap: 0, overflow: "hidden", minHeight: 0, position: "relative",
          }}>
            {chatExpanded ? (
              <div style={{
                overflowY: "hidden", padding: "18px 0 18px 22px",
                borderRight: "1px solid var(--border)",
                display: "flex", flexDirection: "column",
              }}>
                <DynamicSmartChatPanel onCollapse={() => setChatExpanded(false)} />
              </div>
            ) : (
              /* Floating open button when collapsed */
              <button onClick={() => setChatExpanded(true)} style={{
                position: "absolute", left: 0, top: "50%", transform: "translateY(-50%)",
                background: "var(--accent)", color: "#fff", border: "none",
                borderRadius: "0 8px 8px 0", padding: "12px 6px 12px 8px", cursor: "pointer",
                boxShadow: "2px 2px 8px rgba(0,0,0,.15)", zIndex: 90, display: "flex", flexDirection: "column",
                alignItems: "center", gap: 6, fontSize: 10, fontWeight: 700, transition: "background .15s",
              }}
              onMouseEnter={e => e.currentTarget.style.background = "var(--accent-hover, #1d4ed8)"}
              onMouseLeave={e => e.currentTarget.style.background = "var(--accent)"}>
                <span style={{ fontSize: 14 }}>💬</span>
                <span style={{ writingMode: "vertical-rl", textTransform: "uppercase", letterSpacing: ".12em", fontSize: 8 }}>Open Assistant</span>
              </button>
            )}
            <div style={{ overflowY: "auto", padding: "18px 22px" }}>
              <DynamicDashboard />
            </div>
          </main>
        )
      )}
    </div>
  );
}