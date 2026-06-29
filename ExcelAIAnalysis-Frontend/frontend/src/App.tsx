import { useState, useEffect } from "react";
import { useDashboardStore } from "./stores/dashboardStore";
import { useAuthStore }      from "./stores/authStore";
import { Dashboard }         from "./components/Dashboard";
import { DataChatPanel }     from "./components/DataChatPanel";
import { LoginScreen }       from "./components/LoginScreen";
import { DataSourceScreen }  from "./components/DataSourceScreen";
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
  } = useDashboardStore();

  const [view,  setView]  = useState<View>("dashboard");
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", "light");
  }, []);

  const toggleTheme = () =>
    setTheme(t => {
      const next = t === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      return next;
    });

  const handleLogout = async () => {
    await apiLogout();
    clearSession();
  };

  // 1. Not logged in → show login
  if (!sessionId || !user) return <LoginScreen />;

  // 2. Logged in but no data → show data source chooser
  if (!loaded) return <DataSourceScreen />;

  // ── Derived values ──────────────────────────────────────────────────────
  const accent     = ACCENT[account] || "var(--accent)";
  const accounts   = Object.keys(data);
  const portfolios = Object.keys(data[account] ?? {});
  const accData    = data[account] ?? {};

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

  return (
    <div style={{
      minHeight: "100vh", background: "var(--bg-page)",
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
          Data<span style={{ color: accent }}> Analysis</span>
        </div>

        {/* Period badge */}
        <div style={{
          fontSize: 10, background: "var(--accent-soft)",
          color: "var(--accent-text)", padding: "3px 10px",
          borderRadius: 20, fontWeight: 500, whiteSpace: "nowrap",
        }}>
          Aug 2025 – Jan 2026
        </div>
        {/* User info */}
        <div style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: 8 }}>
          👤 {user.full_name || user.username}
        </div>

        {/* Account selector */}
        <span style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: "auto",
          whiteSpace: "nowrap" }}>Account</span>
        <select
          value={account}
          onChange={e => setAccount(e.target.value)}
          style={{ padding: "5px 10px", borderRadius: 7, fontSize: 12,
            fontWeight: 600, cursor: "pointer", appearance: "none" }}>
          {accounts.map(a => <option key={a} value={a}>{a}</option>)}
        </select>

        {/* View toggle */}
        <div style={{
          display: "flex", background: "var(--bg-surface)",
          borderRadius: 8, padding: 3, border: "1px solid var(--border)",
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

        {/* Theme toggle */}
        <ThemeToggle theme={theme} onToggle={toggleTheme} />

        {/* Logout */}
        <button onClick={handleLogout} style={{
          fontSize: 11, padding: "5px 10px", borderRadius: 7,
          border: "1px solid var(--border)", background: "var(--bg-surface)",
          color: "var(--text-secondary)", cursor: "pointer", fontFamily: "inherit",
        }}>Sign out</button>

        {/* PPT download */}
        <a href={`${API}/ppt/${account}`}
          style={{
          fontSize: 11, padding: "5px 12px", borderRadius: 7,
          background: accent, color: "#fff",
          textDecoration: "none", fontWeight: 600, whiteSpace: "nowrap",
        }}>
          ↓ PPT
        </a>
      </header>

      {/* ── Account summary strip ────────────────────────────────────── */}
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

      {/* ── Portfolio tabs ───────────────────────────────────────────── */}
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

      {/* ── Main content ─────────────────────────────────────────────── */}
      <main style={{
        flex: 1, display: "grid",
        gridTemplateColumns: view === "chat" ? "440px 1fr" : "1fr",
        gap: 0, overflow: "hidden", minHeight: 0,
      }}>
        {/* Dashboard view */}
        {view === "dashboard" && (
          <div style={{ overflowY: "auto", padding: "18px 22px" }}>
            <Dashboard />
          </div>
        )}

        {/* Chat view — chat panel left, dashboard right */}
        {view === "chat" && (
          <>
            <div style={{
              overflowY: "hidden", padding: "18px 0 18px 22px",
              borderRight: "1px solid var(--border)",
              display: "flex", flexDirection: "column",
            }}>
              <DataChatPanel />
            </div>
            <div style={{ overflowY: "auto", padding: "18px 22px 18px 18px" }}>
              <Dashboard />
            </div>
          </>
        )}
      </main>
    </div>
  );
}