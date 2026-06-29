import { useState } from "react";
import { useAuthStore } from "../stores/authStore";
import { apiLogin } from "../hooks/Useapi";

export function LoginScreen() {
  const { setSession } = useAuthStore();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) return;
    setLoading(true);
    setError("");
    try {
      const sess = await apiLogin(username.trim(), password.trim());
      setSession(sess.session_id, {
        user_id:   sess.user_id,
        username:  sess.username,
        full_name: sess.full_name,
        role:      sess.role,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: "100vh", display: "flex", alignItems: "center",
      justifyContent: "center", background: "var(--bg-page)", padding: 24,
    }}>
      <div style={{
        background: "var(--bg-card)", borderRadius: 18,
        padding: "48px 52px", maxWidth: 420, width: "100%",
        boxShadow: "var(--shadow-md)", border: "1px solid var(--border)",
      }}>
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            width: 52, height: 52, borderRadius: 14,
            background: "var(--accent-soft)", marginBottom: 14,
          }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none"
              stroke="var(--accent)" strokeWidth="2" strokeLinecap="round">
              <rect x="3" y="3" width="18" height="18" rx="2"/>
              <line x1="3" y1="9" x2="21" y2="9"/>
              <line x1="3" y1="15" x2="21" y2="15"/>
              <line x1="9" y1="9" x2="9" y2="21"/>
            </svg>
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: "var(--text-primary)",
            letterSpacing: "-.4px", margin: 0 }}>
            AI<span style={{ color: "var(--accent)" }}> Analytics</span>
          </h1>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>
            Sign in to access your dashboard
          </p>
        </div>

        {/* Form */}
        <form onSubmit={submit}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 12, fontWeight: 500, color: "var(--text-secondary)",
              display: "block", marginBottom: 6 }}>Username</label>
            <input
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="admin"
              autoFocus
              style={{
                width: "100%", padding: "10px 12px", borderRadius: 8,
                fontSize: 13, background: "var(--bg-surface)",
                border: "1px solid var(--border)", color: "var(--text-primary)",
                fontFamily: "inherit",
              }}
            />
          </div>

          <div style={{ marginBottom: 24 }}>
            <label style={{ fontSize: 12, fontWeight: 500, color: "var(--text-secondary)",
              display: "block", marginBottom: 6 }}>Password</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              style={{
                width: "100%", padding: "10px 12px", borderRadius: 8,
                fontSize: 13, background: "var(--bg-surface)",
                border: "1px solid var(--border)", color: "var(--text-primary)",
                fontFamily: "inherit",
              }}
            />
          </div>

          {error && (
            <div style={{
              marginBottom: 16, padding: "8px 12px", borderRadius: 8,
              background: "#fee2e2", color: "#dc2626", fontSize: 12,
              border: "1px solid #fecaca",
            }}>{error}</div>
          )}

          <button type="submit" disabled={loading} style={{
            width: "100%", padding: "11px", borderRadius: 8,
            background: "var(--accent)", color: "#fff", border: "none",
            fontSize: 14, fontWeight: 600, cursor: "pointer",
            fontFamily: "inherit",
            opacity: loading ? 0.7 : 1,
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          }}>
            {loading && <span className="spinner" style={{
              width: 14, height: 14, borderWidth: 2,
              borderTopColor: "#fff", borderColor: "rgba(255,255,255,.3)",
            }} />}
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        {/* Demo credentials */}
        <div style={{
          marginTop: 24, padding: "12px 14px", borderRadius: 8,
          background: "var(--bg-surface)", border: "1px solid var(--border)",
          fontSize: 11, color: "var(--text-muted)",
        }}>
          <div style={{ fontWeight: 600, marginBottom: 4, color: "var(--text-secondary)" }}>
            Demo credentials
          </div>
          <div>Admin: <code style={{ color: "var(--accent)" }}>admin</code> / <code style={{ color: "var(--accent)" }}>admin123</code></div>
          <div>Viewer: <code style={{ color: "var(--accent)" }}>viewer</code> / <code style={{ color: "var(--accent)" }}>viewer123</code></div>
        </div>
      </div>
    </div>
  );
}