import { create } from "zustand";

export interface User {
  user_id:   number;
  username:  string;
  full_name: string;
  role:      string;
}

interface AuthStore {
  sessionId:  string;
  user:       User | null;
  setSession: (sessionId: string, user: User) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthStore>((set) => ({
  sessionId:    sessionStorage.getItem("session_id") ?? "",
  user:         (() => {
    try {
      const u = sessionStorage.getItem("user");
      return u ? JSON.parse(u) as User : null;
    } catch { return null; }
  })(),

  setSession: (sessionId, user) => {
    sessionStorage.setItem("session_id", sessionId);
    sessionStorage.setItem("user", JSON.stringify(user));
    set({ sessionId, user });
  },

  clearSession: () => {
    sessionStorage.removeItem("session_id");
    sessionStorage.removeItem("user");
    set({ sessionId: "", user: null });
  },
}));