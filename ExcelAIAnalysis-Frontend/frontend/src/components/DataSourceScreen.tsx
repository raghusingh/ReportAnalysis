import { useState, useEffect, useRef } from "react";
import { useDashboardStore } from "../stores/dashboardStore";
import { uploadFile, get, post, API } from "../hooks/Useapi";
import type { DashboardData } from "../types";

interface DBStatus { connected: boolean; has_data: boolean; host?: string; port?: string; db?: string; user?: string; has_password?: boolean }

function UploadingOverlay({ fileName }: { fileName: string }) {
  const steps = ["Reading workbook…", "Parsing sheets…", "Saving to database…", "Almost ready…"];
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep(s => Math.min(s + 1, steps.length - 1)), 900);
    return () => clearInterval(id);
  }, []);

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 200,
      background: "rgba(10,18,30,.78)", backdropFilter: "blur(5px)",
      display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      <div style={{
        background: "var(--bg-card)", borderRadius: 16,
        padding: "40px 48px", textAlign: "center", maxWidth: 380,
        border: "1px solid var(--border)", boxShadow: "var(--shadow-md)",
      }}>
        <div style={{ position: "relative", width: 72, height: 72, margin: "0 auto 22px" }}>
          <svg width="72" height="72" style={{ position: "absolute", inset: 0 }}>
            <circle cx="36" cy="36" r="30" fill="none" stroke="var(--border)" strokeWidth="4" />
            <circle cx="36" cy="36" r="30" fill="none" stroke="var(--accent)" strokeWidth="4"
              strokeLinecap="round" strokeDasharray="188" strokeDashoffset="94"
              style={{ transformOrigin: "50% 50%", animation: "spin 1.1s linear infinite" }} />
          </svg>
          <div style={{ position: "absolute", inset: 0, display: "flex",
            alignItems: "center", justifyContent: "center", fontSize: 24 }}>📊</div>
        </div>
        <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
          Processing {fileName}
        </div>
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 20, minHeight: 18 }}>
          {steps[step]}
        </div>
        <div className="progress-bar-wrap" style={{ marginBottom: 16 }}>
          <div className="progress-bar-fill" />
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 8 }}>
          {steps.map((_, i) => (
            <div key={i} style={{
              width: 7, height: 7, borderRadius: "50%", transition: "background .3s",
              background: i <= step ? "var(--accent)" : "var(--border)",
            }} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function DataSourceScreen() {
  const { setData, setLoaded, setAccount } = useDashboardStore();
  const [dbStatus,  setDbStatus]  = useState<DBStatus | null>(null);
  const [checking,  setChecking]  = useState(true);
  const [uploading, setUploading] = useState(false);
  const [loading,   setLoading]   = useState(false);
  const [fileName,  setFileName]  = useState("");
  const [err,       setErr]       = useState("");
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    get<DBStatus>("/db/status")
      .then(s => setDbStatus(s))
      .catch(() => setDbStatus({ connected: false, has_data: false }))
      .finally(() => setChecking(false));
  }, []);

  const loadFromDB = async () => {
    setLoading(true); setErr("");
    try {
      await post("/db/load", {});
      const dash = await get<DashboardData>("/dashboard");
      setData(dash);
      const first = Object.keys(dash)[0];
      if (first) setAccount(first);
      setLoaded(true);
    } catch (e) { setErr((e as Error).message); }
    finally { setLoading(false); }
  };

  const doUpload = async (file: File) => {
    setFileName(file.name); setUploading(true); setErr("");
    try {
      await uploadFile(file);
      const dash = await get<DashboardData>("/dashboard");
      if (!dash || Object.keys(dash).length === 0) {
        throw new Error("No compatible project data found in workbook. Please ensure your file contains valid delivery data or switch to Universal AI mode.");
      }
      setData(dash);
      const first = Object.keys(dash)[0];
      if (first) setAccount(first);
      setLoaded(true);
    } catch (e) { setErr((e as Error).message); setUploading(false); }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f) doUpload(f);
  };

  return (
    <>
      {uploading && <UploadingOverlay fileName={fileName} />}
      <div style={{
        minHeight: "100vh", display: "flex", alignItems: "center",
        justifyContent: "center", background: "var(--bg-page)", padding: 24,
      }}>
        <div style={{
          background: "var(--bg-card)", borderRadius: 18,
          padding: "44px 52px", maxWidth: 520, width: "100%",
          boxShadow: "var(--shadow-md)", border: "1px solid var(--border)",
        }}>
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: "var(--text-primary)",
              letterSpacing: "-.4px", margin: 0 }}>
              Delivery<span style={{ color: "var(--accent)" }}>OS</span>
            </h1>
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>
              Choose how to load your delivery data
            </p>
          </div>

          {err && (
            <div style={{ marginBottom: 16, padding: "8px 12px", borderRadius: 8,
              background: "#fee2e2", color: "#dc2626", fontSize: 12 }}>{err}</div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

            {/* Option 1 — Load from DB */}
            {checking ? (
              <div style={{ padding: "20px", textAlign: "center", color: "var(--text-muted)",
                fontSize: 12, border: "1px solid var(--border)", borderRadius: 12 }}>
                Checking database…
              </div>
            ) : dbStatus?.connected && dbStatus?.has_data ? (
              <div style={{
                border: "2px solid var(--accent)", borderRadius: 12, padding: "20px 22px",
                background: "var(--accent-soft)", cursor: "pointer",
              }} onClick={loadFromDB}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                  <span style={{ fontSize: 24 }}>🗄️</span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "var(--accent-text)" }}>
                      Load from database
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>
                      Previous data is available in PostgreSQL
                    </div>
                  </div>
                  {loading
                    ? <span className="spinner" style={{ marginLeft: "auto", width: 18, height: 18, borderWidth: 2 }} />
                    : <span style={{ marginLeft: "auto", fontSize: 18, color: "var(--accent)" }}>→</span>
                  }
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20,
                    background: "#dcfce7", color: "#15803d" }}>✓ Connected</span>
                  <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20,
                    background: "#dcfce7", color: "#15803d" }}>✓ Data available</span>
                </div>
              </div>
            ) : (
              <div style={{
                border: "1px solid var(--border)", borderRadius: 12, padding: "20px 22px",
                background: "var(--bg-surface)", opacity: 0.7,
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 24 }}>🗄️</span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-secondary)" }}>
                      Load from database
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                      {!dbStatus?.connected
                        ? `Cannot connect to ${dbStatus?.host ?? 'localhost'}:${dbStatus?.port ?? '5432'}/${dbStatus?.db ?? 'deliveryos'}`
                        : "No data in database yet — upload an Excel file first"}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Divider */}
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>or</span>
              <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
            </div>

            {/* Option 2 — Upload Excel */}
            <div
              onDrop={onDrop}
              onDragOver={e => e.preventDefault()}
              onClick={() => ref.current?.click()}
              style={{
                border: "2px dashed var(--border)", borderRadius: 12,
                padding: "24px 20px", cursor: "pointer", textAlign: "center",
                background: "var(--bg-surface)", transition: "all .15s",
              }}
              onMouseEnter={e => (e.currentTarget.style.borderColor = "var(--accent)")}
              onMouseLeave={e => (e.currentTarget.style.borderColor = "var(--border)")}
            >
              <div style={{ fontSize: 28, marginBottom: 8 }}>⬆</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--accent-text)", marginBottom: 4 }}>
                Upload Excel file
              </div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                Drag & drop or click · .xlsx · data saved to database
              </div>
            </div>
            <input ref={ref} type="file" accept=".xlsx,.xls"
              style={{ display: "none" }}
              onChange={e => { const f = e.target.files?.[0]; if (f) doUpload(f); }} />
          </div>
        </div>
      </div>
    </>
  );
}