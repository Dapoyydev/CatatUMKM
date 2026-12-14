"use client";

import { useEffect } from "react";
import { Boxes, Home, ShoppingBag, Users } from "lucide-react";
import { TabBeranda } from "@/components/TabBeranda";
import { TabKasir } from "@/components/TabKasir";
import { TabMitraLaporan } from "@/components/TabMitraLaporan";
import { TabStok } from "@/components/TabStok";
import { useAppStore } from "@/store/useAppStore";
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
  const { activeTab, setActiveTab, toast, clearToast } = useAppStore();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      clearToast();
    }, 3500);
    return () => clearTimeout(timer);
  }, [toast, clearToast]);

  return (
    <div className="mx-auto min-h-screen max-w-lg bg-slate-100 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      {/* Header Atas Ringkas */}
      <header className="sticky top-0 z-30 border-b-2 border-slate-200 bg-white/95 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-black tracking-tight text-slate-950">
              CatatUMKM
            </h1>
            <p className="text-[11px] font-semibold text-slate-600">
              Stok FIFO 72 Jam & Multi-Mitra
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            SQLite Lokal
          </span>
        </div>
      </header>

      {/* Toast Global */}
      {toast && (
        <div className="fixed inset-x-0 top-16 z-40 mx-auto max-w-lg px-4">
          <div
            onClick={clearToast}
            role="status"
            className={`cursor-pointer rounded-2xl border-2 px-4 py-3 text-xs font-extrabold shadow-lg ${
              toast.type === "error"
                ? "border-rose-700 bg-rose-600 text-white"
                : toast.type === "info"
                  ? "border-amber-500 bg-amber-100 text-amber-950"
                  : "border-emerald-700 bg-emerald-600 text-white"
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}

      {/* Konten Tab Aktif */}
      <main className="px-4 pt-4">
        {activeTab === "beranda" && <TabBeranda />}
        {activeTab === "kasir" && <TabKasir />}
        {activeTab === "stok" && <TabStok />}
        {activeTab === "mitra" && <TabMitraLaporan />}
      </main>

      {/* 4 Bottom Navigation Tabs */}
      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg border-t-2 border-slate-200 bg-white px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(15,23,42,0.06)]"
      >
        <div className="grid grid-cols-4 gap-1">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-extrabold transition ${
                  isActive
                    ? "bg-slate-950 text-white"
                    : "text-slate-600 active:bg-slate-100"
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
