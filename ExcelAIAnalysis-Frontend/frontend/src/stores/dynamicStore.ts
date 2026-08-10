import { create } from "zustand";
import { post, get as apiGet, uploadDynamicFile, loadDynamicFromDB } from "../hooks/Useapi";
import type { UIChatMessage } from "./dashboardStore";

export interface DynamicAccountContent {
  summary_strip: { label: string; value: string }[];
  tabs: string[];
  data: Record<string, {
    kpis: { label: string; value: string; subtext?: string }[];
    overview_table?: {
      title: string;
      columns: string[];
      rows: { cells: Record<string, any>; status_col?: string; status_val?: string }[];
    };
    top_panels: {
      id: string;
      title: string;
      type: "chart" | "table";
      chart_type?: "line" | "bar" | "pie" | "area" | "radar" | "scatter" | "donut";
      data?: any;
      columns?: string[];
      rows?: any[];
    }[];
    bottom_panels: {
      id: string;
      title: string;
      type: "chart" | "table";
      chart_type?: "line" | "bar" | "pie" | "area" | "radar" | "scatter" | "donut";
      data?: any;
      columns?: string[];
      rows?: any[];
    }[];
  }>;
}

export interface DynamicDashboardData {
  title: string;
  summary: string;
  metadata?: {
    projects?: string;
    duration?: string;
  };
  accounts?: string[];
  account_data?: Record<string, DynamicAccountContent>;
  summary_strip?: { label: string; value: string }[];
  tabs?: string[];
  data?: Record<string, any>;
}

interface DynamicStore {
  dynamicLoaded: boolean;
  dynamicData: DynamicDashboardData | null;
  dynamicLoading: boolean;
  dynamicChatMessages: UIChatMessage[];
  account: string;
  activeTab: string;
  selectedPeriod: string;

  setDynamicLoaded: (v: boolean) => void;
  setDynamicData: (d: DynamicDashboardData | null) => void;
  setDynamicLoading: (v: boolean) => void;
  addDynamicChatMessage: (msg: UIChatMessage) => void;
  updateLastDynamicMessage: (update: Partial<UIChatMessage>) => void;
  clearDynamicChat: () => void;
  setAccount: (acc: string) => void;
  setActiveTab: (tab: string) => void;
  setSelectedPeriod: (p: string) => void;

  uploadFile: (file: File) => Promise<void>;
  loadFromDB: () => Promise<void>;
  sendCommand: (text: string) => Promise<void>;
  setChartTypeDirect: (panelId: string, chartType: any) => void;
  removePanelDirect: (panelId: string) => void;
  loadStatus: () => Promise<void>;
  clearDashboard: () => Promise<void>;
  clearDynamicState: () => void;
}

export const useDynamicStore = create<DynamicStore>((set, get) => ({
  dynamicLoaded: false,
  dynamicData: null,
  dynamicLoading: false,
  account: "",
  activeTab: "",
  selectedPeriod: "All",
  dynamicChatMessages: [
    {
      id: "welcome-dynamic",
      role: "assistant",
      text: "Hi! Upload any CSV or Excel file and I will generate a fully custom analysis dashboard on the fly. Afterwards, you can type commands here to edit the dashboard, add charts, or refine calculations.",
    },
  ],

  setDynamicLoaded: (v) => set({ dynamicLoaded: v }),
  setDynamicData: (d) => set({ dynamicData: d }),
  setDynamicLoading: (v) => set({ dynamicLoading: v }),
  addDynamicChatMessage: (msg) =>
    set((s) => ({ dynamicChatMessages: [...s.dynamicChatMessages, msg] })),

  updateLastDynamicMessage: (update) =>
    set((s) => {
      const msgs = [...s.dynamicChatMessages];
      if (!msgs.length) return {};
      msgs[msgs.length - 1] = { ...msgs[msgs.length - 1], ...update };
      return { dynamicChatMessages: msgs };
    }),

  clearDynamicChat: () =>
    set({
      dynamicChatMessages: [
        {
          id: "welcome-dynamic",
          role: "assistant",
          text: "Chat cleared. How would you like to update the dashboard?",
        },
      ],
    }),

  setAccount: (acc: string) => {
    const data = get().dynamicData;
    if (!data) return;
    if (data.account_data && data.account_data[acc]) {
      const accData = data.account_data[acc];
      const tabs = accData.tabs || Object.keys(accData.data || {});
      set({ account: acc, activeTab: tabs[0] || "", selectedPeriod: "All" });
    } else {
      set({ account: acc, selectedPeriod: "All" });
    }
  },

  setActiveTab: (tab) => set({ activeTab: tab, selectedPeriod: "All" }),

  setSelectedPeriod: (p) => set({ selectedPeriod: p }),

  uploadFile: async (file: File) => {
    set({ dynamicLoading: true });
    try {
      const res = await uploadDynamicFile(file);
      const accounts = res.accounts || (res.account_data ? Object.keys(res.account_data) : []);
      const firstAcc = accounts[0] || "";
      const currentAccData = res.account_data && firstAcc ? res.account_data[firstAcc] : res;
      const tabsList = (currentAccData.tabs && currentAccData.tabs.length > 0) ? currentAccData.tabs : Object.keys(currentAccData.data || {});
      const firstTab = tabsList[0] || "";
      set({ dynamicData: res, dynamicLoaded: true, account: firstAcc, activeTab: firstTab, selectedPeriod: "All" });
      get().addDynamicChatMessage({
        id: `upload-${Date.now()}`,
        role: "assistant",
        text: `✨ Successfully analyzed **${file.name}** and generated a custom dashboard!`,
      });
    } catch (e) {
      get().addDynamicChatMessage({
        id: `err-${Date.now()}`,
        role: "assistant",
        text: `✕ Failed to generate dashboard: ${(e as Error).message}`,
      });
      throw e;
    } finally {
      set({ dynamicLoading: false });
    }
  },

  loadFromDB: async () => {
    set({ dynamicLoading: true });
    try {
      const res = await loadDynamicFromDB();
      const accounts = res.accounts || (res.account_data ? Object.keys(res.account_data) : []);
      const firstAcc = accounts[0] || "";
      const currentAccData = res.account_data && firstAcc ? res.account_data[firstAcc] : res;
      const tabsList = (currentAccData.tabs && currentAccData.tabs.length > 0) ? currentAccData.tabs : Object.keys(currentAccData.data || {});
      const firstTab = tabsList[0] || "";
      set({ dynamicData: res, dynamicLoaded: true, account: firstAcc, activeTab: firstTab, selectedPeriod: "All" });
      get().addDynamicChatMessage({
        id: `db-load-${Date.now()}`,
        role: "assistant",
        text: `✨ Successfully loaded project data from the database and built your custom AI dashboard!`,
      });
    } catch (e) {
      get().addDynamicChatMessage({
        id: `err-${Date.now()}`,
        role: "assistant",
        text: `✕ Failed to load dashboard from database: ${(e as Error).message}`,
      });
      throw e;
    } finally {
      set({ dynamicLoading: false });
    }
  },

  sendCommand: async (text: string) => {
    set({ dynamicLoading: true });
    const uid = Date.now().toString();
    get().addDynamicChatMessage({ id: uid, role: "user", text });
    get().addDynamicChatMessage({ id: uid + "l", role: "assistant", text: "", loading: true });

    try {
      const res = await post<DynamicDashboardData>("/dynamic/command", { message: text });
      // Keep selected tab if still available, else default to first
      const acc = get().account;
      const currentAccData = res.account_data && acc ? res.account_data[acc] : res;
      const tabsList = (currentAccData.tabs && currentAccData.tabs.length > 0)
        ? currentAccData.tabs
        : Object.keys(currentAccData.data || {});

      const currentTab = get().activeTab;
      const nextTab = tabsList.includes(currentTab)
        ? currentTab
        : (tabsList.length > 0 ? tabsList[0] : "");
      
      set({ dynamicData: res, activeTab: nextTab, selectedPeriod: "All" });
      get().updateLastDynamicMessage({
        loading: false,
        text: "✦ Updated dashboard successfully!",
      });
    } catch (e) {
      get().updateLastDynamicMessage({
        loading: false,
        text: `✕ Failed to refine dashboard: ${(e as Error).message}`,
      });
    } finally {
      set({ dynamicLoading: false });
    }
  },

  setChartTypeDirect: (panelId: string, chartType: any) => {
    set((s) => {
      if (!s.dynamicData || !s.activeTab) return {};
      const dataObj = s.dynamicData.data || s.dynamicData.account_data?.[s.account]?.data;
      if (!dataObj || !dataObj[s.activeTab]) return {};
      const tabData = dataObj[s.activeTab];

      const updatePanelList = (panels: any[]) =>
        panels.map((p) => (p.id === panelId ? { ...p, chart_type: chartType } : p));

      if (s.dynamicData.data) {
        return {
          dynamicData: {
            ...s.dynamicData,
            data: {
              ...s.dynamicData.data,
              [s.activeTab]: {
                ...tabData,
                top_panels: updatePanelList(tabData.top_panels || []),
                bottom_panels: updatePanelList(tabData.bottom_panels || []),
              },
            },
          },
        };
      }
      return {};
    });
  },

  removePanelDirect: (panelId: string) => {
    set((s) => {
      if (!s.dynamicData || !s.activeTab) return {};
      const dataObj = s.dynamicData.data || s.dynamicData.account_data?.[s.account]?.data;
      if (!dataObj || !dataObj[s.activeTab]) return {};
      const tabData = dataObj[s.activeTab];

      const filterPanelList = (panels: any[]) => panels.filter((p) => p.id !== panelId);

      if (s.dynamicData.data) {
        return {
          dynamicData: {
            ...s.dynamicData,
            data: {
              ...s.dynamicData.data,
              [s.activeTab]: {
                ...tabData,
                top_panels: filterPanelList(tabData.top_panels || []),
                bottom_panels: filterPanelList(tabData.bottom_panels || []),
              },
            },
          },
        };
      }
      return {};
    });
  },

  loadStatus: async () => {
    try {
      const res = await apiGet<{ loaded: boolean; data?: DynamicDashboardData }>("/dynamic/status");
      if (res.loaded && res.data) {
        const accounts = res.data.accounts || (res.data.account_data ? Object.keys(res.data.account_data) : []);
        const firstAcc = accounts[0] || "";
        const currentAccData = res.data.account_data && firstAcc ? res.data.account_data[firstAcc] : res.data;
        const tabsList = (currentAccData.tabs && currentAccData.tabs.length > 0) ? currentAccData.tabs : Object.keys(currentAccData.data || {});
        const firstTab = tabsList[0] || "";
        set({ dynamicData: res.data, dynamicLoaded: true, account: firstAcc, activeTab: firstTab, selectedPeriod: "All" });
      }
    } catch (e) {
      console.error("Failed to fetch dynamic status", e);
    }
  },

  clearDashboard: async () => {
    try {
      await post("/dynamic/clear", {});
      set({
        dynamicData: null,
        dynamicLoaded: false,
        activeTab: "",
        selectedPeriod: "All",
        dynamicChatMessages: [
          {
            id: "welcome-dynamic",
            role: "assistant",
            text: "Hi! Upload any CSV or Excel file and I will generate a fully custom analysis dashboard on the fly. Afterwards, you can type commands here to edit the dashboard, add charts, or refine calculations.",
          },
        ],
      });
    } catch (e) {
      console.error("Failed to clear dynamic dashboard", e);
    }
  },

  clearDynamicState: () => set({
    dynamicData: null,
    dynamicLoaded: false,
    account: "",
    activeTab: "",
    selectedPeriod: "All",
    dynamicChatMessages: [
      {
        id: "welcome-dynamic",
        role: "assistant",
        text: "Hi! Upload any CSV or Excel file and I will generate a fully custom analysis dashboard on the fly. Afterwards, you can type commands here to edit the dashboard, add charts, or refine calculations.",
      },
    ],
  }),
}));
