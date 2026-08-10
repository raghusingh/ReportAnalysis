import { useState, useRef, useEffect } from "react";
import { useDynamicStore } from "../stores/dynamicStore";
import type { UIChatMessage } from "../stores/dashboardStore";

const SUGGESTIONS = [
  "Change the first chart to area",
  "Rename dashboard title to Analytics Summarizer",
  "Add a table showing top records",
  "Add a KPI card for maximum value",
  "Change the product chart to a donut chart",
  "Remove the summary table widget",
];

function TypingDots() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 2px" }}>
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="typing-dot"
          style={{ animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </div>
  );
}

function Bubble({ msg }: { msg: UIChatMessage }) {
  const isUser = msg.role === "user";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: isUser ? "flex-end" : "flex-start",
        marginBottom: 14,
      }}
    >
      <div
        style={{
          fontSize: 9,
          color: "var(--text-muted)",
          marginBottom: 4,
          textTransform: "uppercase",
          letterSpacing: ".06em",
          paddingLeft: isUser ? 0 : 4,
          paddingRight: isUser ? 4 : 0,
        }}
      >
        {isUser ? "You" : "AI Assistant"}
      </div>

      <div
        style={{
          maxWidth: "90%",
          padding: "10px 14px",
          borderRadius: isUser ? "12px 12px 2px 12px" : "12px 12px 12px 2px",
          background: isUser ? "var(--accent)" : "var(--bg-surface)",
          border: isUser ? "none" : "1px solid var(--border)",
          fontSize: 13,
          lineHeight: 1.65,
          color: isUser ? "#fff" : "var(--text-primary)",
          whiteSpace: "pre-wrap",
        }}
      >
        {msg.loading ? <TypingDots /> : msg.text}
      </div>
    </div>
  );
}

export function DynamicSmartChatPanel({ onCollapse }: { onCollapse?: () => void }) {
  const {
    dynamicChatMessages,
    dynamicLoading,
    sendCommand,
    clearDynamicChat,
    clearDashboard,
  } = useDynamicStore();

  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [dynamicChatMessages]);

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || dynamicLoading) return;
    setInput("");
    await sendCommand(message);
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        background: "var(--bg-card)",
        borderRadius: 12,
        border: "1px solid var(--border)",
        overflow: "hidden",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "11px 16px",
          flexShrink: 0,
          background: "linear-gradient(135deg, #0d1e37 0%, #152741 100%)",
          borderBottom: "1px solid rgba(255,255,255,.06)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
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
          <div className="pulse-dot" style={{ background: "#10b981" }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#e2eaf4" }}>
              Universal AI Assistant
            </div>
            <div style={{ fontSize: 10, color: "#4d6b88" }}>
              Refine formulas · Modify charts · Add widgets
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            onClick={() => clearDynamicChat()}
            title="Clear Chat History"
            style={{
              fontSize: 10,
              padding: "3px 8px",
              borderRadius: 6,
              cursor: "pointer",
              border: "1px solid rgba(255,255,255,.12)",
              background: "transparent",
              color: "#8faabb",
              fontFamily: "inherit",
              transition: "all .15s",
            }}
          >
            Clear
          </button>
          <button
            onClick={() => clearDashboard()}
            title="Reset dataset / Upload another"
            style={{
              fontSize: 10,
              padding: "3px 8px",
              borderRadius: 6,
              cursor: "pointer",
              border: "1px solid rgba(239, 68, 68, 0.4)",
              background: "rgba(239, 68, 68, 0.08)",
              color: "#f87171",
              fontFamily: "inherit",
              fontWeight: 600,
              transition: "all .15s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "rgba(239, 68, 68, 0.18)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "rgba(239, 68, 68, 0.08)";
            }}
          >
            Reset
          </button>
        </div>
      </div>

      {/* Loading Overlay */}
      {dynamicLoading && (
        <div
          style={{
            padding: "6px 14px",
            flexShrink: 0,
            background: "var(--accent-soft)",
            borderBottom: "1px solid var(--border-light)",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span className="spinner" style={{ width: 12, height: 12, borderWidth: 2 }} />
          <span style={{ fontSize: 11, color: "var(--accent-text)", fontWeight: 500 }}>
            Analyzing and updating python scripts…
          </span>
        </div>
      )}

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: "14px 16px", minHeight: 0 }}>
        {dynamicChatMessages.map((m) => (
          <Bubble key={m.id} msg={m} />
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Suggestions */}
      <div
        style={{
          padding: "7px 14px",
          borderTop: "1px solid var(--border-light)",
          display: "flex",
          flexWrap: "wrap",
          gap: 5,
          flexShrink: 0,
          background: "var(--bg-surface)",
          maxHeight: 80,
          overflowY: "auto",
        }}
      >
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            className="chip"
            onClick={() => send(s)}
            disabled={dynamicLoading}
            style={{ fontSize: 10, opacity: dynamicLoading ? 0.6 : 1 }}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Input Form */}
      <div
        style={{
          padding: "10px 14px",
          borderTop: "1px solid var(--border)",
          display: "flex",
          gap: 8,
          flexShrink: 0,
          background: "var(--bg-card)",
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Ask AI to change, add, or correct things..."
          disabled={dynamicLoading}
          style={{ flex: 1, padding: "9px 12px", borderRadius: 8, fontSize: 13 }}
        />
        <button
          onClick={() => send()}
          disabled={dynamicLoading || !input.trim()}
          style={{
            padding: "9px 18px",
            background: "#12243d",
            color: "#e2eaf4",
            border: "1px solid #1c2e47",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
            fontFamily: "inherit",
            opacity: dynamicLoading || !input.trim() ? 0.5 : 1,
            display: "flex",
            alignItems: "center",
            gap: 6,
            whiteSpace: "nowrap",
          }}
        >
          {dynamicLoading && (
            <span
              className="spinner"
              style={{
                width: 13,
                height: 13,
                borderWidth: 2,
                borderTopColor: "#34d399",
                borderColor: "rgba(52,211,153,.2)",
              }}
            />
          )}
          {dynamicLoading ? "Refining" : "Send"}
        </button>
      </div>
    </div>
  );
}
