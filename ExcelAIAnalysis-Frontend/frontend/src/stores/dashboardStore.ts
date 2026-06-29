import { create } from "zustand";
import type { DashboardData, PanelId, ChartType, PanelState } from "../types";

const DEFAULT_LAYOUT: PanelState[] = [
  { id: "velocity", chartType: "line" },
  { id: "defects",  chartType: "bar"  },
  { id: "remarks"                      },
  { id: "rag"                          },
];

interface DashboardStore {
  // Data
  data:     DashboardData;
  setData:  (d: DashboardData) => void;
  loaded:   boolean;
  setLoaded:(v: boolean) => void;

  // Navigation
  account:      string;
  portfolio:    string;
  setAccount:   (a: string) => void;
  setPortfolio: (p: string) => void;

  // Panel state
  panels:        PanelState[];
  setChartType:  (panelId: PanelId, type: ChartType) => void;
  movePanel:     (panelId: PanelId, dir: "up" | "down" | "top" | "bottom") => void;
  applyLayout:   (ids: string[]) => void;

  // AI command reply
  commandReply:    string;
  setCommandReply: (r: string) => void;
}

export const useDashboardStore = create<DashboardStore>((set, get) => ({
  // ── Data ──────────────────────────────────────────────────────────────
  data:     {},
  setData:  (d) => set({ data: d }),
  loaded:   false,
  setLoaded:(v) => set({ loaded: v }),

  // ── Navigation ────────────────────────────────────────────────────────
  account:   "",
  portfolio: "",

  setAccount: (a) => {
    const firstPort = Object.keys(get().data[a] ?? {})[0] ?? "";
    set({ account: a, portfolio: firstPort });
  },

  setPortfolio: (p) => set({ portfolio: p }),

  // ── Panels ────────────────────────────────────────────────────────────
  panels: DEFAULT_LAYOUT,

  setChartType: (panelId, type) =>
    set(s => ({
      panels: s.panels.map(p => p.id === panelId ? { ...p, chartType: type } : p),
    })),

  movePanel: (panelId, dir) =>
    set(s => {
      const arr = [...s.panels];
      const idx = arr.findIndex(p => p.id === panelId);
      if (idx === -1) return {};
      const [item] = arr.splice(idx, 1);
      if      (dir === "up")     arr.splice(Math.max(0, idx - 1),          0, item);
      else if (dir === "down")   arr.splice(Math.min(arr.length, idx + 1), 0, item);
      else if (dir === "top")    arr.unshift(item);
      else                       arr.push(item);
      return { panels: arr };
    }),

  applyLayout: (ids) =>
    set(s => {
      const map = Object.fromEntries(s.panels.map(p => [p.id, p]));
      // Reorder panels that appear in ids, preserving chartType state
      const reordered = ids.filter(id => id in map).map(id => map[id]);
      // Add back any panels not mentioned in ids (keeps all panels)
      const mentioned = new Set(ids);
      const rest = s.panels.filter(p => !mentioned.has(p.id));
      return { panels: [...reordered, ...rest] };
    }),

  // ── AI reply ──────────────────────────────────────────────────────────
  commandReply:    "",
  setCommandReply: (r) => set({ commandReply: r }),
}));