"use client";

import { useEffect, useState } from "react";
import { Boxes, Home, ShoppingBag, Sparkles, Users } from "lucide-react";
import { TabBeranda } from "@/components/TabBeranda";
import { TabKasir } from "@/components/TabKasir";
import { TabMitraLaporan } from "@/components/TabMitraLaporan";
import { TabStok } from "@/components/TabStok";
import { useAppStore, type ToastMessage } from "@/store/useAppStore";
import type { AppTab } from "@/types";

const NAV_TABS: Array<{
  id: AppTab;
  label: string;
  icon: typeof Home;
}> = [
  { id: "beranda", label: "Beranda", icon: Home },
  { id: "kasir", label: "Kasir", icon: ShoppingBag },
  { id: "stok", label: "Stok & Batch", icon: Boxes },
  { id: "mitra", label: "Mitra & Laporan", icon: Users },
];

export default function HomePage() {
  const {
    activeTab,
    setActiveTab,
    toast,
    clearToast,
    reducedMotion,
    setReducedMotion,
    toggleReducedMotion,
  } = useAppStore();

  const [visibleToast, setVisibleToast] = useState<ToastMessage | null>(null);
  const [toastExiting, setToastExiting] = useState(false);

  // Sinkronisasi preferensi Reduced Motion OS saat pertama dimuat
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setReducedMotion(true);
    }
  }, [setReducedMotion]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = reducedMotion
      ? "true"
      : "false";
  }, [reducedMotion]);

  // Kelola masuk (250ms) & keluar cepat (150ms) pada Toast Global
  useEffect(() => {
    if (toast) {
      setVisibleToast(toast);
      setToastExiting(false);
      const timer = setTimeout(() => {
        clearToast();
      }, 3500);
      return () => clearTimeout(timer);
    }
    if (!visibleToast) return;
    setToastExiting(true);
    const exitTimer = setTimeout(() => {
      setVisibleToast(null);
      setToastExiting(false);
    }, 150);
    return () => clearTimeout(exitTimer);
  }, [toast, clearToast, visibleToast]);

  const activeIndex = Math.max(
    0,
    NAV_TABS.findIndex((t) => t.id === activeTab)
  );

  return (
    <div className="mx-auto min-h-screen max-w-lg bg-slate-100 pb-24">
      {/* Header Atas Ringkas */}
      <header className="sticky top-0 z-30 border-b-2 border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-black tracking-tight text-slate-950">
              CatatUMKM
            </h1>
            <p className="text-[11px] font-semibold text-slate-600">
              Stok FIFO 72 Jam & Multi-Mitra
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleReducedMotion}
              aria-pressed={reducedMotion}
              title={
                reducedMotion
                  ? "Mode Kurangi Gerakan aktif (ketuk untuk animasi penuh)"
                  : "Ketuk untuk mengaktifkan Mode Kurangi Gerakan"
              }
              className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition active:scale-95 ${
                reducedMotion
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 bg-slate-100 text-slate-700"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              {reducedMotion ? "Gerak Min" : "Gerak"}
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
              <span className="h-2 w-2 rounded-full bg-emerald-600" />
              SQLite Lokal
            </span>
          </div>
        </div>
      </header>

      {/* Toast Global (250ms masuk, 150ms keluar) */}
      {visibleToast && (
        <div className="fixed inset-x-0 top-16 z-40 mx-auto max-w-lg px-4">
          <div
            onClick={clearToast}
            role="status"
            className={`cursor-pointer rounded-2xl border-2 px-4 py-3 text-xs font-extrabold shadow-lg ${
              toastExiting ? "catat-toast-out" : "catat-toast-in"
            } ${
              visibleToast.type === "error"
                ? "border-rose-700 bg-rose-600 text-white"
                : visibleToast.type === "info"
                  ? "border-amber-500 bg-amber-100 text-amber-950"
                  : "border-emerald-700 bg-emerald-600 text-white"
            }`}
          >
            {visibleToast.message}
          </div>
        </div>
      )}

      {/* Konten Tab Aktif dengan transisi spring */}
      <main key={activeTab} className="catat-tab-enter px-4 pt-4">
        {activeTab === "beranda" && <TabBeranda />}
        {activeTab === "kasir" && <TabKasir />}
        {activeTab === "stok" && <TabStok />}
        {activeTab === "mitra" && <TabMitraLaporan />}
      </main>

      {/* 4 Bottom Navigation Tabs dengan pil geser Shared Element */}
      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg border-t-2 border-slate-200 bg-white px-2 py-1.5 shadow-[0_-4px_12px_rgba(15,23,42,0.06)]"
      >
        <div className="relative grid grid-cols-4">
          <div className="pointer-events-none absolute inset-0">
            <div
              className="catat-spring-pill h-full px-0.5"
              style={{
                width: "25%",
                transform: `translateX(${activeIndex * 100}%)`,
              }}
            >
              <div className="h-full w-full rounded-xl bg-slate-950 shadow-sm" />
            </div>
          </div>

          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative z-10 flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-extrabold transition-colors duration-200 active:scale-95 ${
                  isActive ? "text-white" : "text-slate-600"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
