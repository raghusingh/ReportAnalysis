import { useState, useEffect, useRef } from "react";
import { useDynamicStore } from "../stores/dynamicStore";
import { get } from "../hooks/Useapi";

interface DBStatus {
  connected: boolean;
  has_data: boolean;
  host?: string;
  port?: string;
  db?: string;
  user?: string;
  has_password?: boolean;
}

export function DynamicUploadZone() {
  const { uploadFile, loadFromDB, dynamicLoading } = useDynamicStore();
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [dbStatus, setDbStatus] = useState<DBStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    get<DBStatus>("/db/status")
      .then((s) => setDbStatus(s))
      .catch(() => setDbStatus({ connected: false, has_data: false }))
      .finally(() => setChecking(false));
  }, []);

  const handleFile = async (file: File) => {
    setFileName(file.name);
    setError("");
    try {
      await uploadFile(file);
    } catch (e) {
      setError((e as Error).message || "Failed to process the dataset.");
    }
  };

  const handleDBLoad = async () => {
    setFileName("Database Connection");
    setError("");
    try {
      await loadFromDB();
    } catch (e) {
      setError((e as Error).message || "Failed to load report from database.");
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        flex: 1,
        padding: "40px 24px",
        background: "var(--bg-page)",
      }}
    >
      <div
        className="card"
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          padding: "44px 52px",
          maxWidth: 500,
          width: "100%",
          boxShadow: "var(--shadow-md)",
          textAlign: "center",
        }}
      >
        <div style={{ marginBottom: 24 }}>
          <h2
            style={{
              fontSize: 20,
              fontWeight: 700,
              color: "var(--text-primary)",
              letterSpacing: "-.4px",
              margin: 0,
            }}
          >
            Universal AI <span style={{ color: "var(--accent)" }}>Dashboard</span>
          </h2>
          <p style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6, lineHeight: 1.5 }}>
            Generate a custom delivery status dashboard. Choose to load directly from your active PostgreSQL database or upload any custom Excel/CSV workbook.
          </p>
        </div>

        {error && (
          <div
            style={{
              marginBottom: 16,
              padding: "10px 14px",
              borderRadius: 8,
              background: "#fee2e2",
              color: "#dc2626",
              fontSize: 12,
              textAlign: "left",
            }}
          >
            {error}
          </div>
        )}

        {dynamicLoading ? (
          <div
            style={{
              padding: "40px 20px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div style={{ position: "relative", width: 64, height: 64, marginBottom: 20 }}>
              <svg width="64" height="64" style={{ position: "absolute", inset: 0 }}>
                <circle cx="32" cy="32" r="28" fill="none" stroke="var(--border)" strokeWidth="4" />
                <circle
                  cx="32"
                  cy="32"
                  r="28"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray="176"
                  strokeDashoffset="88"
                  style={{
                    transformOrigin: "50% 50%",
                    animation: "spin 1.1s linear infinite",
                  }}
                />
              </svg>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 22,
                }}
              >
                🤖
              </div>
            </div>
            <div
              style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", marginBottom: 4 }}
            >
              Generating AI Code for {fileName}...
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
              Analyzing schema, writing data aggregations, and building charts on the fly.
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Database Loader option */}
            {checking ? (
              <div
                style={{
                  padding: "16px",
                  textAlign: "center",
                  color: "var(--text-muted)",
                  fontSize: 11,
                  border: "1px solid var(--border)",
                  borderRadius: 12,
                }}
              >
                Checking database status…
              </div>
            ) : dbStatus?.connected && dbStatus?.has_data ? (
              <div
                style={{
                  border: "2px solid var(--accent)",
                  borderRadius: 12,
                  padding: "16px 20px",
                  background: "var(--accent-soft)",
                  cursor: "pointer",
                  textAlign: "left",
                  transition: "all .15s",
                }}
                onClick={handleDBLoad}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                  <span style={{ fontSize: 24 }}>🗄️</span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "var(--accent-text)" }}>
                      Load from database
                    </div>
                    <div style={{ fontSize: 10, color: "var(--text-secondary)", marginTop: 2 }}>
                      Retrieve raw data sheets from PostgreSQL and build report
                    </div>
                  </div>
                  <span style={{ marginLeft: "auto", fontSize: 16, color: "var(--accent)" }}>→</span>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <span
                    style={{
                      fontSize: 9,
                      padding: "2px 8px",
                      borderRadius: 20,
                      background: "#dcfce7",
                      color: "#15803d",
                      fontWeight: 600,
                    }}
                  >
                    ✓ Connected
                  </span>
                  <span
                    style={{
                      fontSize: 9,
                      padding: "2px 8px",
                      borderRadius: 20,
                      background: "#dcfce7",
                      color: "#15803d",
                      fontWeight: 600,
                    }}
                  >
                    ✓ Data available
                  </span>
                </div>
              </div>
            ) : null}

            {/* Divider */}
            {dbStatus?.connected && dbStatus?.has_data && (
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>or</span>
                <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
              </div>
            )}

            {/* Upload Zone option */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: `2px dashed ${dragOver ? "var(--accent)" : "var(--border)"}`,
                borderRadius: 12,
                padding: "36px 20px",
                cursor: "pointer",
                background: dragOver ? "var(--accent-soft)" : "var(--bg-surface)",
                transition: "all .15s ease-in-out",
              }}
            >
              <div style={{ fontSize: 32, marginBottom: 12 }}>✨</div>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  color: "var(--accent-text)",
                  marginBottom: 6,
                }}
              >
                Upload your dataset workbook
              </div>
              <div style={{ fontSize: 11, color: "var(--text-secondary)", marginBottom: 4 }}>
                Drag & drop here or click to browse
              </div>
              <div style={{ fontSize: 9, color: "var(--text-muted)" }}>
                Supports XLSX, XLS, CSV files
              </div>
            </div>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
        />
      </div>
    </div>
  );
}
