/**
 * SmartChatPanel.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Unified AI chat that handles BOTH:
 *   1. Dashboard control  — add/remove/reorder/change widgets
 *   2. Data analysis      — free-form queries with charts
 *
 * All dashboard mutations go through the Zustand store so the live
 * dashboard reflects changes instantly without any page reload.
 */
import { useState, useRef, useEffect } from "react";
import { post } from "../hooks/Useapi";
import { ChartRenderer } from "./ChartRenderer";
import { useDashboardStore, type UIChatMessage } from "../stores/dashboardStore";
import type { DashboardCommand, ChatResponse, ChartData, PanelId, ChartType } from "../types";

// ── Panel labels ──────────────────────────────────────────────────────────
const PANEL_LABELS: Record<string, string> = {
  velocity: "Velocity Trend",
  defects:  "Defect Trend",
  remarks:  "Remarks",
  rag:      "RAG Table",
  heatmap:  "Velocity Heatmap",
  team:     "Team Composition",
};

// ── Intent detection: does the message look like a dashboard command? ─────
// We do a lightweight client-side check first to route to the right API.
const DASHBOARD_KEYWORDS = [
  /\b(add|show|display|enable|bring back|restore)\b.*(widget|panel|chart|section|velocity|defect|remark|rag|heatmap|team)/i,
  /\b(remove|hide|close|delete|collapse)\b.*(widget|panel|chart|section|velocity|defect|remark|rag|heatmap|team)/i,
  /\b(move|shift|put|place|reorder|swap)\b.*(velocity|defect|remark|rag|heatmap|team|panel|up|down|top|bottom)/i,
  /\bchange\b.*(chart|velocity|defect)\b.*(line|bar|area|pie|radar|scatter)/i,
  /\b(generate|create|make|export)\b.*(ppt|powerpoint|presentation)/i,
  /\b(what|why|how|tell me|explain|insight|analyse|analyze)\b/i,
  /\bshow\s+(defect|velocity|team|rag|heatmap|remark)/i,
  /\b(filter|duration|period)\b/i,
];

function isDashboardCommand(msg: string): boolean {
  return DASHBOARD_KEYWORDS.some(re => re.test(msg));
}

// ── Add/Remove panel detection (client-side, no API needed) ──────────────
type LocalAction =
  | { type: "add";    panelId: PanelId; label: string }
  | { type: "remove"; panelId: PanelId; label: string }
  | null;

function detectLocalPanelAction(msg: string): LocalAction {
  const lower = msg.toLowerCase();

  const panelMatch = (Object.entries(PANEL_LABELS) as [PanelId, string][]).find(
    ([id, label]) =>
      lower.includes(id) ||
      lower.includes(label.toLowerCase()) ||
      (id === "rag" && lower.includes("rag")) ||
      (id === "heatmap" && (lower.includes("heatmap") || lower.includes("heat map"))) ||
      (id === "team" && (lower.includes("team") || lower.includes("composition"))) ||
      (id === "remarks" && lower.includes("remark")) ||
      (id === "defects" && lower.includes("defect")) ||
      (id === "velocity" && lower.includes("velocit"))
  );

  if (!panelMatch) return null;
  const [panelId, label] = panelMatch;

  const isAdd    = /\b(add|show|display|enable|bring back|restore|unhide)\b/i.test(msg);
  const isRemove = /\b(remove|hide|close|delete|collapse|take off)\b/i.test(msg);

  if (isAdd)    return { type: "add",    panelId, label };
  if (isRemove) return { type: "remove", panelId, label };
  return null;
}

// ── Suggestion chips ──────────────────────────────────────────────────────
const SUGGESTIONS = [
  // Dashboard control
  "Remove the heatmap widget",
  "Add team composition back",
  "Remove remarks panel",
  "Move velocity to top",
  "Change defects to area chart",
  "Generate PPT for this portfolio",
  // Data queries
  "Velocity trend for Verizon RyDE",
  "Top 5 projects by defects",
  "H1 vs H2 team size comparison",
  "Automation coverage by project",
  "Defect close rate by project",
];

// ── Typing dots ───────────────────────────────────────────────────────────
function TypingDots() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 2px" }}>
      {[0, 1, 2].map(i => (
        <div key={i} className="typing-dot"
          style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </div>
  );
}

// ── Action badge shown on assistant messages that touched the dashboard ───
function ActionBadge({ action }: { action: string }) {
  const map: Record<string, { label: string; bg: string; fg: string }> = {
    add:           { label: "✦ Widget Added",    bg: "#dcfce7", fg: "#15803d" },
    remove:        { label: "✕ Widget Removed",  bg: "#fee2e2", fg: "#dc2626" },
    change_chart:  { label: "◈ Chart Changed",   bg: "#eff6ff", fg: "#2563eb" },
    move_panel:    { label: "⇅ Panel Moved",     bg: "#f5f3ff", fg: "#7c3aed" },
    generate_ppt:  { label: "⬇ PPT Generated",  bg: "#fefce8", fg: "#b45309" },
    show_insight:  { label: "✦ AI Insight",      bg: "#f0fdf4", fg: "#15803d" },
    filter_chart:  { label: "⊟ Chart Filtered",  bg: "#eff6ff", fg: "#2563eb" },
    data_query:    { label: "◎ Data Query",      bg: "#f8fafc", fg: "#475569" },
  };
  const s = map[action];
  if (!s) return null;
  return (
    <span style={{
      display: "inline-block", fontSize: 9, fontWeight: 700,
      padding: "2px 8px", borderRadius: 20, marginBottom: 6,
      background: s.bg, color: s.fg, letterSpacing: ".04em",
    }}>
      {s.label}
    </span>
  );
}

// ── Chat bubble ───────────────────────────────────────────────────────────
function Bubble({ msg }: { msg: UIChatMessage }) {
  const isUser = msg.role === "user";

  return (
    <div style={{
      display: "flex", flexDirection: "column",
      alignItems: isUser ? "flex-end" : "flex-start",
      marginBottom: 14,
    }}>
      <div style={{
        fontSize: 9, color: "var(--text-muted)", marginBottom: 4,
        textTransform: "uppercase", letterSpacing: ".06em",
        paddingLeft: isUser ? 0 : 4, paddingRight: isUser ? 4 : 0,
      }}>
        {isUser ? "You" : "AI Assistant"}
      </div>

      {/* Action badge */}
      {msg.action && !isUser && (
        <div style={{ paddingLeft: 4, marginBottom: 2 }}>
          <ActionBadge action={msg.action} />
        </div>
      )}

      {/* Bubble */}
      <div style={{
        maxWidth: "90%", padding: "10px 14px",
        borderRadius: isUser ? "12px 12px 2px 12px" : "12px 12px 12px 2px",
        background:   isUser ? "var(--accent)" : "var(--bg-surface)",
        border:       isUser ? "none" : "1px solid var(--border)",
        fontSize: 13, lineHeight: 1.65,
        color: isUser ? "#fff" : "var(--text-primary)",
        whiteSpace: "pre-wrap",
      }}>
        {msg.loading ? <TypingDots /> : msg.text}
      </div>

      {/* Chart result */}
      {!!msg.chart && !msg.loading && (
        <div className="card" style={{ width: "100%", marginTop: 10, padding: "14px 16px" }}>
          <div style={{
            fontSize: 12, fontWeight: 600,
            color: "var(--text-primary)", marginBottom: 10,
          }}>
            {(msg.chart as ChartData).title}
          </div>
          <ChartRenderer chart={msg.chart as ChartData} height={200} />
        </div>
      )}
    </div>
  );
}

// ── Widget visibility panel ───────────────────────────────────────────────
function WidgetManager() {
  const { panels, addPanel, removePanel } = useDashboardStore();

  return (
    <div style={{
      padding: "10px 14px",
      borderTop: "1px solid var(--border-light)",
      background: "var(--bg-surface)",
      flexShrink: 0,
    }}>
      <div style={{ fontSize: 9, color: "var(--text-muted)", textTransform: "uppercase",
        letterSpacing: ".07em", marginBottom: 7 }}>
        Widgets
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
        {panels.map(p => {
          const isVisible = p.visible !== false;
          return (
            <button
              key={p.id}
              onClick={() => isVisible ? removePanel(p.id as PanelId) : addPanel(p.id as PanelId)}
              title={isVisible ? `Remove ${PANEL_LABELS[p.id]}` : `Add ${PANEL_LABELS[p.id]}`}
              style={{
                fontSize: 10, padding: "3px 9px", borderRadius: 20, cursor: "pointer",
                fontFamily: "inherit", transition: "all .15s",
                border: isVisible ? "1px solid var(--accent)" : "1px dashed var(--border)",
                background: isVisible ? "var(--accent-soft)" : "transparent",
                color: isVisible ? "var(--accent-text)" : "var(--text-muted)",
              }}
            >
              {isVisible ? "✓ " : "+ "}{PANEL_LABELS[p.id]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Main SmartChatPanel ───────────────────────────────────────────────────
export function SmartChatPanel({ onCollapse }: { onCollapse?: () => void }) {
  const {
    account, portfolio, panels,
    chatMessages, addChatMessage, updateLastMessage, clearChat,
    addPanel, removePanel, setChartType, movePanel, applyLayout, setCommandReply,
    setSelectedPeriod,
    data,
  } = useDashboardStore();

  const [input,   setInput]   = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  const send = async (rawMsg?: string) => {
    const text = (rawMsg ?? input).trim();
    if (!text || loading) return;
    setInput("");
    setLoading(true);

    const uid = Date.now().toString();

    // Add user bubble
    addChatMessage({ id: uid, role: "user", text });
    // Add loading assistant bubble
    addChatMessage({ id: uid + "l", role: "assistant", text: "", loading: true });

    try {
      // ── Step 1: Check for client-side add/remove first (no API needed) ──
      const localAction = detectLocalPanelAction(text);
      if (localAction) {
        const { type, panelId, label } = localAction;
        const alreadyVisible = panels.find(p => p.id === panelId)?.visible !== false;

        if (type === "add" && alreadyVisible) {
          updateLastMessage({
            loading: false,
            text: `The ${label} widget is already visible on the dashboard.`,
            action: "add",
          });
          return;
        }
        if (type === "remove" && !alreadyVisible) {
          updateLastMessage({
            loading: false,
            text: `The ${label} widget is already hidden. Say "add ${label}" to bring it back.`,
            action: "remove",
          });
          return;
        }

        if (type === "add") {
          addPanel(panelId);
          updateLastMessage({
            loading: false,
            text: `✦ Added the **${label}** widget back to your dashboard.`,
            action: "add",
          });
        } else {
          removePanel(panelId);
          updateLastMessage({
            loading: false,
            text: `Removed the **${label}** widget from your dashboard. Say "add ${label}" to restore it.`,
            action: "remove",
          });
        }
        return;
      }

      // ── Step 2: Route to dashboard command API or data chat API ──────────
      if (isDashboardCommand(text)) {
        const result = await post<DashboardCommand>("/dashboard-command", {
          message: text, account, portfolio,
          layout: panels.filter(p => p.visible !== false).map(p => p.id),
        });

        // Apply dashboard mutations
        if (result.action === "change_chart" && result.panel && result.chart_type) {
          setChartType(result.panel as PanelId, result.chart_type as ChartType);
        }
        if (result.action === "filter_dashboard" && result.period) {
          setSelectedPeriod(result.period);
        }
        if (result.new_layout && result.new_layout.length > 0) {
          applyLayout(result.new_layout);
        }
        if (result.pptx_base64 && result.pptx_filename) {
          const bytes = Uint8Array.from(atob(result.pptx_base64), c => c.charCodeAt(0));
          const url   = URL.createObjectURL(new Blob([bytes], {
            type: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
          }));
          Object.assign(document.createElement("a"), {
            href: url, download: result.pptx_filename,
          }).click();
          URL.revokeObjectURL(url);
        }

        setCommandReply(result.reply || "Done.");
        updateLastMessage({
          loading: false,
          text:    result.reply || "Done.",
          action:  result.action,
        });

      } else {
        // Data chat
        const result = await post<ChatResponse>("/chat", { message: text });
        updateLastMessage({
          loading: false,
          text:   result.analysis || "Here is the chart:",
          chart:  result.chart_data?.datasets?.length > 0 ? result.chart_data : undefined,
          action: "data_query",
        });
      }

    } catch (e) {
      updateLastMessage({
        loading: false,
        text: `Error: ${(e as Error).message}`,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      display: "flex", flexDirection: "column", height: "100%",
      background: "var(--bg-card)", borderRadius: 12,
      border: "1px solid var(--border)", overflow: "hidden",
      boxShadow: "var(--shadow-sm)",
    }}>
      {/* Header */}
      <div style={{
        padding: "11px 16px", flexShrink: 0,
        background: "linear-gradient(135deg, #0f1e36 0%, #162944 100%)",
        borderBottom: "1px solid rgba(255,255,255,.06)",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {onCollapse && (
            <button onClick={onCollapse} title="Collapse Panel" style={{
              border: "none", background: "transparent", color: "#8faabb", cursor: "pointer", fontSize: 15, fontWeight: "bold",
              marginRight: 4, transition: "color .15s", padding: "4px"
            }}
            onMouseEnter={e => e.currentTarget.style.color = "#fff"}
            onMouseLeave={e => e.currentTarget.style.color = "#8faabb"}>
              ◂
            </button>
          )}
          <div className="pulse-dot" />
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#e2eaf4" }}>
              Dashboard Assistant
            </div>
            <div style={{ fontSize: 10, color: "#4d6b88" }}>
              Add · Remove · Reorder widgets · Query data
            </div>
          </div>
        </div>
        <button
          onClick={() => clearChat()}
          title="Clear chat"
          style={{
            fontSize: 10, padding: "3px 9px", borderRadius: 6, cursor: "pointer",
            border: "1px solid rgba(255,255,255,.1)", background: "transparent",
            color: "#4d6b88", fontFamily: "inherit",
          }}
        >
          Clear
        </button>
      </div>

      {/* Loading bar */}
      {loading && (
        <div style={{
          padding: "6px 14px", flexShrink: 0,
          background: "var(--accent-soft)",
          borderBottom: "1px solid var(--border-light)",
          display: "flex", alignItems: "center", gap: 8,
        }}>
          <span className="spinner" style={{ width: 12, height: 12, borderWidth: 2 }} />
          <span style={{ fontSize: 11, color: "var(--accent-text)", fontWeight: 500 }}>
            Working on it…
          </span>
        </div>
      )}

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: "14px 16px", minHeight: 0 }}>
        {chatMessages.map(m => <Bubble key={m.id} msg={m} />)}
        <div ref={bottomRef} />
      </div>

      {/* Widget manager */}
      <WidgetManager />

      {/* Suggestion chips */}
      <div style={{
        padding: "7px 14px",
        borderTop: "1px solid var(--border-light)",
        display: "flex", flexWrap: "wrap", gap: 5, flexShrink: 0,
        background: "var(--bg-surface)",
        maxHeight: 80, overflowY: "auto",
      }}>
        {SUGGESTIONS.map(s => (
          <button key={s} className="chip" onClick={() => send(s)}
            style={{ fontSize: 10 }}>{s}</button>
        ))}
      </div>

      {/* Input */}
      <div style={{
        padding: "10px 14px",
        borderTop: "1px solid var(--border)",
        display: "flex", gap: 8, flexShrink: 0,
        background: "var(--bg-card)",
      }}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && send()}
          placeholder="Add/remove widgets, change charts, query data…"
          style={{ flex: 1, padding: "9px 12px", borderRadius: 8, fontSize: 13 }}
        />
        <button
          onClick={() => send()}
          disabled={loading || !input.trim()}
          style={{
            padding: "9px 18px",
            background: "#162944", color: "#e2eaf4",
            border: "1px solid #243548", borderRadius: 8,
            fontSize: 13, fontWeight: 600, cursor: "pointer",
            fontFamily: "inherit",
            opacity: loading || !input.trim() ? 0.5 : 1,
            display: "flex", alignItems: "center", gap: 6,
            whiteSpace: "nowrap",
          }}
        >
          {loading && (
            <span className="spinner" style={{
              width: 13, height: 13, borderWidth: 2,
              borderTopColor: "#60a5fa",
              borderColor: "rgba(96,165,250,.2)",
            }} />
          )}
          {loading ? "…" : "Send"}
        </button>
      </div>
    </div>
  );
}
