import { useState, useEffect } from "react";
import { useAuthStore } from "../stores/authStore";

export const API = "/api";

// ── Session header helper ─────────────────────────────────────────────────

function sessionHeaders(): Record<string, string> {
  const sid = useAuthStore.getState().sessionId;
  return sid ? { "X-Session-Id": sid } : {};
}

// ── Generic data-fetching hook ────────────────────────────────────────────

export function useApi<T>(endpoint: string, skip = false) {
  const [data,    setData]    = useState<T | null>(null);
  const [loading, setLoading] = useState(!skip);
  const [error,   setError]   = useState<string | null>(null);

  useEffect(() => {
    if (skip) return;
    let cancelled = false;
    setLoading(true);
    fetch(`${API}${endpoint}`, { headers: sessionHeaders() })
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<T>; })
      .then(d => { if (!cancelled) { setData(d); setLoading(false); } })
      .catch(e => { if (!cancelled) { setError((e as Error).message); setLoading(false); } });
    return () => { cancelled = true; };
  }, [endpoint, skip]);

  return { data, loading, error, setData };
}

// ── Auth helpers ──────────────────────────────────────────────────────────

export async function apiLogin(username: string, password: string) {
  const r = await fetch(`${API}/auth/login`, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify({ username, password }),
  });
  if (!r.ok) {
    const b = await r.json().catch(() => ({})) as { detail?: string };
    throw new Error(b.detail ?? "Invalid username or password");
  }
  return r.json();
}

export async function apiLogout() {
  await fetch(`${API}/auth/logout`, {
    method:  "POST",
    headers: sessionHeaders(),
  }).catch(() => {});
}

// ── Upload helper ─────────────────────────────────────────────────────────

export async function uploadFile(file: File) {
  const form = new FormData();
  form.append("file", file);
  const r = await fetch(`${API}/upload`, {
    method:  "POST",
    headers: sessionHeaders(),
    body:    form,
  });
  if (!r.ok) {
    const b = await r.json().catch(() => ({})) as { detail?: string };
    throw new Error(b.detail ?? `HTTP ${r.status}`);
  }
  return r.json();
}

export async function uploadDynamicFile(file: File) {
  const form = new FormData();
  form.append("file", file);
  const r = await fetch(`${API}/dynamic/upload`, {
    method:  "POST",
    headers: sessionHeaders(),
    body:    form,
  });
  if (!r.ok) {
    const b = await r.json().catch(() => ({})) as { detail?: string };
    throw new Error(b.detail ?? `HTTP ${r.status}`);
  }
  return r.json();
}

export async function loadDynamicFromDB() {
  const r = await fetch(`${API}/dynamic/db-load`, {
    method:  "POST",
    headers: sessionHeaders(),
  });
  if (!r.ok) {
    const b = await r.json().catch(() => ({})) as { detail?: string };
    throw new Error(b.detail ?? `HTTP ${r.status}`);
  }
  return r.json();
}

// ── POST helper ───────────────────────────────────────────────────────────

export async function post<T>(endpoint: string, body: unknown): Promise<T> {
  const r = await fetch(`${API}${endpoint}`, {
    method:  "POST",
    headers: { "Content-Type": "application/json", ...sessionHeaders() },
    body:    JSON.stringify(body),
  });
  if (!r.ok) {
    const b = await r.json().catch(() => ({})) as { detail?: string };
    throw new Error(b.detail ?? `HTTP ${r.status}`);
  }
  return r.json() as Promise<T>;
}

// ── GET helper ────────────────────────────────────────────────────────────

export async function get<T>(endpoint: string): Promise<T> {
  const r = await fetch(`${API}${endpoint}`, { headers: sessionHeaders() });
  if (!r.ok) {
    const b = await r.json().catch(() => ({})) as { detail?: string };
    throw new Error(b.detail ?? `HTTP ${r.status}`);
  }
  return r.json() as Promise<T>;
}