import { useState, useRef, useEffect } from "react";
import { post } from "../hooks/Useapi";
import { ChartRenderer } from "./ChartRenderer";
import type { ChatMessage, ChatResponse } from "../types";

const SUGGESTIONS = [
  "Velocity trend for Verizon RyDE",
  "Top 5 projects by defects bar",
  "H1 vs H2 team size comparison",
  "Automation coverage by project",
  "Defect close rate by project",
  "Sep to Nov velocity line chart",
  "Coinstar GPR sprint velocity",
  "Quality execution rate by project",
  "All projects team composition",
  "Top 3 projects by avg velocity",
  "Open defects by project desc",
  "Liberty Broadband defects trend",
  "Stories completed Verizon RyDE",
  "H1 vs H2 velocity bar chart",
];

// ── Typing indicator ──────────────────────────────────────────────────────
function TypingDots() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 3, padding: "4px 2px" }}>
      <div className="typing-dot" />
      <div className="typing-dot" />
      <div className="typing-dot" />
    </div>
  );
}

// ── Loading bar shown while AI is working ─────────────────────────────────
function AnalysingBar() {
  return (
    <div style={{
      padding: "7px 14px", flexShrink: 0,
      background: "var(--accent-soft)",
      borderBottom: "1px solid var(--border-light)",
      display: "flex", alignItems: "center", gap: 8,
    }}>
      <span className="spinner" style={{ width: 13, height: 13, borderWidth: 2 }} />
      <span style={{ fontSize: 11, color: "var(--accent-text)", fontWeight: 500 }}>
        Analysing your data…
      </span>
      <div className="progress-bar-wrap" style={{ flex: 1 }}>
        <div className="progress-bar-fill" />
      </div>
    </div>
  );
}

// ── Chat bubble ───────────────────────────────────────────────────────────
function Bubble({ msg }: { msg: ChatMessage }) {
  const isUser = msg.role === "user";

  return (
    <div style={{
      display: "flex", flexDirection: "column",
      alignItems: isUser ? "flex-end" : "flex-start",
      marginBottom: 16,
    }}>
      {/* Role label */}
      <div style={{
        fontSize: 9, color: "var(--text-muted)", marginBottom: 4,
        textTransform: "uppercase", letterSpacing: ".06em",
        paddingLeft: isUser ? 0 : 4, paddingRight: isUser ? 4 : 0,
      }}>
        {isUser ? "You" : "AI Analysis"}
      </div>

      {/* Bubble */}
      <div style={{
        maxWidth: "88%", padding: "10px 14px",
        borderRadius: isUser ? "12px 12px 2px 12px" : "12px 12px 12px 2px",
        background:   isUser ? "var(--accent)" : "var(--bg-surface)",
        border:       isUser ? "none" : "1px solid var(--border)",
        fontSize: 13, lineHeight: 1.6,
        color: isUser ? "#fff" : "var(--text-primary)",
      }}>
        {msg.loading ? <TypingDots /> : msg.text}
      </div>

      {/* Chart result */}
      {msg.chart && !msg.loading && (
        <div className="card" style={{ width: "100%", marginTop: 10, padding: "14px 16px" }}>
          <div style={{
            fontSize: 13, fontWeight: 600,
            color: "var(--text-primary)", marginBottom: 12,
          }}>
            {msg.chart.title}
          </div>
          <ChartRenderer chart={msg.chart} height={210} />
        </div>
      )}
    </div>
  );
}

// ── Main DataChatPanel component ──────────────────────────────────────────
export function DataChatPanel({ onCollapse }: { onCollapse?: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([{
    id:   "0",
    role: "assistant",
    text: "Ask me anything about the delivery data — velocity, defects, team, RAG, automation. I can filter by account, portfolio, project, period, or month range and render any chart type.",
  }]);
  const [input,   setInput]   = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = async (rawMsg?: string) => {
    const text = rawMsg ?? input.trim();
    if (!text || loading) return;
    setInput("");
    setLoading(true);

    const uid = Date.now().toString();
    setMessages(prev => [
      ...prev,
      { id: uid,       role: "user",      text },
      { id: uid + "l", role: "assistant", text: "", loading: true },
    ]);

    try {
      const result = await post<ChatResponse>("/chat", { message: text });
      setMessages(prev => [
        ...prev.slice(0, -1),
        {
          id:    uid + "r",
          role:  "assistant",
          text:  result.analysis || "Here is the chart:",
          chart: result.chart_data?.datasets?.length > 0
                 ? result.chart_data
                 : undefined,
        },
      ]);
    } catch (e) {
      setMessages(prev => [
        ...prev.slice(0, -1),
        { id: "err", role: "assistant", text: `Error: ${(e as Error).message}` },
      ]);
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
        padding: "12px 16px", flexShrink: 0,
        background: "linear-gradient(135deg, #0f1e36 0%, #162944 100%)",
        borderBottom: "1px solid rgba(255,255,255,.06)",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div className="pulse-dot" />
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#e2eaf4" }}>
              Data Analysis Chat
            </div>
            <div style={{ fontSize: 10, color: "#4d6b88" }}>
              Free-form queries · Gemini AI · LangGraph · all Excel sheets
            </div>
          </div>
        </div>
        {onCollapse && (
          <button onClick={onCollapse} title="Collapse Panel" style={{
            border: "none", background: "transparent", color: "#8faabb", cursor: "pointer", fontSize: 15, fontWeight: "bold",
            padding: "4px 8px", borderRadius: 4, transition: "color .15s"
          }}
          onMouseEnter={e => e.currentTarget.style.color = "#fff"}
          onMouseLeave={e => e.currentTarget.style.color = "#8faabb"}>
            ◂
          </button>
        )}
      </div>

      {/* Analysing progress bar */}
      {loading && <AnalysingBar />}

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: "14px 16px", minHeight: 0 }}>
        {messages.map(m => <Bubble key={m.id} msg={m} />)}
        <div ref={bottomRef} />
      </div>

      {/* Suggestion chips */}
      <div style={{
        padding: "8px 14px",
        borderTop: "1px solid var(--border-light)",
        display: "flex", flexWrap: "wrap", gap: 5, flexShrink: 0,
        background: "var(--bg-surface)",
      }}>
        {SUGGESTIONS.map(s => (
          <button key={s} className="chip" onClick={() => send(s)}>{s}</button>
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
          placeholder="e.g. 'Verizon RyDE velocity trend', 'top 5 by defects', 'H1 vs H2 team'…"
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
          {loading ? "Analysing" : "Ask"}
        </button>
      </div>
    </div>
  );
}