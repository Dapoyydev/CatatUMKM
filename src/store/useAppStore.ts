"use client";

import { create } from "zustand";
import type { AppTab } from "@/types";

export type MitraSubTab = "MITRA" | "LAPORAN";

export interface ToastMessage {
  id: number;
  type: "success" | "error" | "info";
  message: string;
}

interface AppState {
  activeTab: AppTab;
  mitraSubTab: MitraSubTab;
  reducedMotion: boolean;
  refreshKey: number;
  toast: ToastMessage | null;
  setActiveTab: (tab: AppTab) => void;
  setMitraSubTab: (subTab: MitraSubTab) => void;
  openLaporan: () => void;
  setReducedMotion: (val: boolean) => void;
  toggleReducedMotion: () => void;
  triggerRefresh: () => void;
  showToast: (message: string, type?: ToastMessage["type"]) => void;
  clearToast: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeTab: "beranda",
  mitraSubTab: "MITRA",
  reducedMotion: false,
  refreshKey: 0,
  toast: null,
  setActiveTab: (tab) => set({ activeTab: tab }),
  setMitraSubTab: (subTab) => set({ mitraSubTab: subTab }),
  openLaporan: () => set({ activeTab: "mitra", mitraSubTab: "LAPORAN" }),
  setReducedMotion: (val) => set({ reducedMotion: val }),
  toggleReducedMotion: () =>
    set((state) => ({ reducedMotion: !state.reducedMotion })),
  triggerRefresh: () => set((state) => ({ refreshKey: state.refreshKey + 1 })),
  showToast: (message, type = "success") =>
    set({
      toast: { id: Date.now(), type, message },
    }),
  clearToast: () => set({ toast: null }),
}));
