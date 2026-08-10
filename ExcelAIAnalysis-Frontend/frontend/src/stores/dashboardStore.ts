import { create } from "zustand";
import type { DashboardData, PanelId, ChartType, PanelState } from "../types";

// All available panels with defaults
export const ALL_PANELS: PanelState[] = [
  { id: "velocity", chartType: "line",  visible: true  },
  { id: "defects",  chartType: "bar",   visible: true  },
  { id: "remarks",                       visible: true  },
  { id: "rag",                           visible: true  },
  { id: "heatmap",                       visible: true  },
  { id: "team",                          visible: true  },
];

// Chat message type for unified chat
export interface UIChatMessage {
  id:        string;
  role:      "user" | "assistant";
  text:      string;
  chart?:    unknown;
  action?:   string;   // what dashboard action was taken
  loading?:  boolean;
}

interface DashboardStore {
  // Data
  data:      DashboardData;
  setData:   (d: DashboardData) => void;
  loaded:    boolean;
  setLoaded: (v: boolean) => void;

  // Navigation
  account:           string;
  portfolio:         string;
  misProject:        string;
  subProjectName:    string;
  selectedPeriod:    string;
  setAccount:        (a: string) => void;
  setPortfolio:      (p: string) => void;
  setMisProject:     (m: string) => void;
  setSubProjectName: (s: string) => void;
  setSelectedPeriod: (p: string) => void;

  // Panel state — now includes visibility
  panels:         PanelState[];
  setChartType:   (panelId: PanelId, type: ChartType) => void;
  movePanel:      (panelId: PanelId, dir: "up" | "down" | "top" | "bottom") => void;
  applyLayout:    (ids: string[]) => void;
  addPanel:       (panelId: PanelId) => void;
  removePanel:    (panelId: PanelId) => void;
  togglePanel:    (panelId: PanelId) => void;
  resetPanels:    () => void;

  // Unified AI chat history
  chatMessages:       UIChatMessage[];
  addChatMessage:     (msg: UIChatMessage) => void;
  updateLastMessage:  (update: Partial<UIChatMessage>) => void;
  clearChat:          () => void;

  // AI command reply (legacy — still used by AICommandBar)
  commandReply:    string;
  setCommandReply: (r: string) => void;
  clearDashboardState: () => void;
}

export const useDashboardStore = create<DashboardStore>((set, get) => ({
  // ── Data ──────────────────────────────────────────────────────────────
  data:     {},
  setData:  (d) => set({ data: d }),
  loaded:   false,
  setLoaded:(v) => set({ loaded: v }),

  // ── Navigation ────────────────────────────────────────────────────────
  account:        "",
  portfolio:      "",
  misProject:     "All",
  subProjectName: "All",
  selectedPeriod: "All",

  setAccount: (a) => {
    const firstPort = Object.keys(get().data[a] ?? {})[0] ?? "";
    set({ account: a, portfolio: firstPort, misProject: "All", subProjectName: "All", selectedPeriod: "All" });
  },

  setPortfolio: (p) => set({ portfolio: p, misProject: "All", subProjectName: "All", selectedPeriod: "All" }),

  setSelectedPeriod: (p) => set({ selectedPeriod: p }),

  setMisProject: (m) => {
    if (m === "All") {
      set({ misProject: "All", subProjectName: "All" });
      return;
    }
    const pid = parseInt(m.replace("PRO-", ""), 10);
    const acc = get().account;
    const port = get().portfolio;
    const subRag = get().data[acc]?.[port]?.sub_rag ?? [];
    const matched = subRag.find((s: any) => s.id === pid);
    set({
      misProject: m,
      subProjectName: matched ? matched.name : "All"
    });
  },

  setSubProjectName: (s) => {
    if (s === "All") {
      set({ misProject: "All", subProjectName: "All" });
      return;
    }
    const acc = get().account;
    const port = get().portfolio;
    const subRag = get().data[acc]?.[port]?.sub_rag ?? [];
    const matched = subRag.find((item: any) => item.name === s);
    set({
      subProjectName: s,
      misProject: matched ? `PRO-${matched.id}` : "All"
    });
  },

  // ── Panels ────────────────────────────────────────────────────────────
  panels: ALL_PANELS.map(p => ({ ...p })),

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
      const reordered = ids.filter(id => id in map).map(id => map[id]);
      const mentioned = new Set(ids);
      const rest = s.panels.filter(p => !mentioned.has(p.id));
      return { panels: [...reordered, ...rest] };
    }),

  addPanel: (panelId) =>
    set(s => ({
      panels: s.panels.map(p =>
        p.id === panelId ? { ...p, visible: true } : p
      ),
    })),

  removePanel: (panelId) =>
    set(s => ({
      panels: s.panels.map(p =>
        p.id === panelId ? { ...p, visible: false } : p
      ),
    })),

  togglePanel: (panelId) =>
    set(s => ({
      panels: s.panels.map(p =>
        p.id === panelId ? { ...p, visible: !p.visible } : p
      ),
    })),

  resetPanels: () =>
    set({ panels: ALL_PANELS.map(p => ({ ...p })) }),

  // ── Unified chat ──────────────────────────────────────────────────────
  chatMessages: [{
    id:   "welcome",
    role: "assistant",
    text: "Hi! I can control your dashboard and analyse your data. Try:\n• \"Remove the heatmap widget\"\n• \"Add team composition back\"\n• \"Move velocity to top\"\n• \"Show velocity trend for Verizon\"\n• \"Change defects chart to area\"\n• \"Generate PPT for this portfolio\"",
  }],

  addChatMessage: (msg) =>
    set(s => ({ chatMessages: [...s.chatMessages, msg] })),

  updateLastMessage: (update) =>
    set(s => {
      const msgs = [...s.chatMessages];
      if (!msgs.length) return {};
      msgs[msgs.length - 1] = { ...msgs[msgs.length - 1], ...update };
      return { chatMessages: msgs };
    }),

  clearChat: () =>
    set({ chatMessages: [{
      id:   "welcome",
      role: "assistant",
      text: "Chat cleared. How can I help?",
    }]}),

  // ── AI reply (legacy) ─────────────────────────────────────────────────
  commandReply:    "",
  setCommandReply: (r) => set({ commandReply: r }),

  clearDashboardState: () => set({
    data: {},
    loaded: false,
    account: "",
    portfolio: "",
    misProject: "All",
    subProjectName: "All",
    selectedPeriod: "All",
    commandReply: "",
    chatMessages: [{
      id:   "welcome",
      role: "assistant",
      text: "Hi! I can control your dashboard and analyse your data. Try:\n• \"Remove the heatmap widget\"\n• \"Add team composition back\"\n• \"Move velocity to top\"\n• \"Show velocity trend for Verizon\"\n• \"Change defects chart to area\"\n• \"Generate PPT for this portfolio\"",
    }],
  }),
}));
