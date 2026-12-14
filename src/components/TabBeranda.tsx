"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Flame,
  PackageCheck,
  PlusCircle,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { RollingNumber, staggerStyle } from "@/components/Motion";
import {
  OpexModal,
  ProductionModal,
  WasteModal,
  type WasteTargetFromRadar,
} from "@/components/Modals";
import { apiJson, freshnessBadgeClass } from "@/lib/client-api";
import { formatDateID, formatRupiah } from "@/lib/format";
import { useAppStore } from "@/store/useAppStore";
import type { DashboardSummary, ProductWithStock } from "@/types";

export function TabBeranda() {
  const { refreshKey, setActiveTab, openLaporan } = useAppStore();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [openProdModal, setOpenProdModal] = useState(false);
  const [openOpexModal, setOpenOpexModal] = useState(false);
  const [wasteTarget, setWasteTarget] = useState<WasteTargetFromRadar | null>(
    null
  );

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [dashData, prodData] = await Promise.all([
          apiJson<DashboardSummary>("/api/dashboard"),
          apiJson<ProductWithStock[]>("/api/products"),
        ]);
        if (!active) return;
        setSummary(dashData);
        setProducts(prodData);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat beranda.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-3 text-sm font-bold text-rose-900">
          {error}
        </div>
      )}

      {/* Dual Hero Card: Saldo Kas Riil vs Profit Bersih Hari Ini */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={openLaporan}
          className="cursor-pointer rounded-2xl border-2 border-slate-900 bg-slate-900 p-4 text-left text-white shadow-sm transition-transform duration-200 active:scale-[0.97]"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-slate-300">
            <span>Saldo Kas Riil</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-1.5 text-2xl font-black tracking-tight text-white">
            {summary ? (
              <RollingNumber
                value={summary.saldo_kas_riil}
                format={formatRupiah}
              />
            ) : (
              "..."
            )}
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-300">
            Uang tunai/rekening riil • Ketuk untuk rincian
          </p>
        </button>

        <button
          type="button"
          onClick={openLaporan}
          className="cursor-pointer rounded-2xl border-2 border-emerald-700 bg-emerald-600 p-4 text-left text-white shadow-sm transition-transform duration-200 active:scale-[0.97]"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-emerald-100">
            <span>Profit Bersih Hari Ini</span>
            <TrendingUp className="h-4 w-4 text-white" />
          </div>
          <p className="mt-1.5 text-2xl font-black tracking-tight text-white">
            {summary ? (
              <RollingNumber
                value={summary.profit_bersih_hari_ini}
                format={formatRupiah}
              />
            ) : (
              "..."
            )}
          </p>
          <p className="mt-1 text-[11px] font-medium text-emerald-100">
            {summary
              ? `Omzet ${formatRupiah(summary.omzet_pusat_hari_ini)} • HPP ${formatRupiah(summary.hpp_terjual_pusat_hari_ini)} • OPEX ${formatRupiah(summary.opex_hari_ini)}`
              : "Laba akrual pusat + mitra"}
          </p>
        </button>
      </div>

      {/* Nilai Aset Sisa Stok (Bukan Rugi) */}
      <button
        type="button"
        onClick={() => setActiveTab("stok")}
        className="w-full cursor-pointer rounded-2xl border-2 border-sky-200 bg-sky-50 p-4 text-left transition-transform duration-200 active:scale-[0.97]"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-extrabold uppercase text-sky-900">
              Nilai Aset Sisa Stok (&lt;72j — Bukan Rugi)
            </p>
            <p className="mt-0.5 text-xl font-black text-sky-950">
              {summary ? (
                <RollingNumber
                  value={summary.total_nilai_aset_stok}
                  format={formatRupiah}
                />
              ) : (
                "..."
              )}
            </p>
          </div>
          <PackageCheck className="h-8 w-8 shrink-0 text-sky-700" />
        </div>
        {summary && (
          <div className="mt-2 flex flex-wrap gap-3 text-xs font-bold text-sky-900">
            <span>Pusat: {formatRupiah(summary.nilai_aset_stok_pusat)}</span>
            <span>•</span>
            <span>Mitra: {formatRupiah(summary.nilai_aset_stok_mitra)}</span>
            {summary.waste_pusat_hari_ini > 0 && (
              <>
                <span>•</span>
                <span className="text-rose-700">
                  Waste Hari Ini: {formatRupiah(summary.waste_pusat_hari_ini)}
                </span>
              </>
            )}
          </div>
        )}
      </button>

      {/* Tombol Aksi Cepat Outdoor-Friendly */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setOpenProdModal(true)}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-emerald-700 bg-emerald-600 px-3 text-sm font-extrabold text-white shadow-sm transition-transform duration-200 active:scale-[0.97] active:bg-emerald-700"
        >
          <PlusCircle className="h-5 w-5 shrink-0" />
          <span>+ Produksi Pagi</span>
        </button>

        <button
          type="button"
          onClick={() => setOpenOpexModal(true)}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-rose-700 bg-rose-600 px-3 text-sm font-extrabold text-white shadow-sm transition-transform duration-200 active:scale-[0.97] active:bg-rose-700"
        >
          <Flame className="h-5 w-5 shrink-0" />
          <span>- Catat OPEX</span>
        </button>
      </div>

      {/* Radar Kesegaran Stok (Pusat & Mitra) */}
      <section className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-950">
              Radar Kesegaran Stok (FIFO)
            </h2>
            <p className="text-xs font-medium text-slate-600">
              Hijau 0-24j • Kuning 24-48j • Merah 48-72j+
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("stok")}
            className="min-h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-bold text-slate-800"
          >
            Semua Batch
          </button>
        </div>

        {loading && !summary ? (
          <p className="py-4 text-center text-sm font-medium text-slate-500">
            Memuat radar stok...
          </p>
        ) : !summary || summary.radar_kesegaran.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-sm font-medium text-slate-600">
            Belum ada stok aktif. Tekan <strong>+ Produksi Pagi</strong> untuk
            memulai batch hari ini.
          </div>
        ) : (
          <div className="space-y-2.5">
            {summary.radar_kesegaran.map((item, idx) => (
              <div
                key={item.key}
                style={staggerStyle(idx)}
                className="catat-stagger-in flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${freshnessBadgeClass(
                        item.freshness.level
                      )}`}
                    >
                      {item.freshness.level} • {item.freshness.ageHours}j
                    </span>
                    <span className="truncate text-xs font-bold text-slate-700">
                      {item.lokasi_label}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-sm font-extrabold text-slate-950">
                    {item.nama_item}{" "}
                    <span className="font-semibold text-slate-600">
                      ({item.kode_batch})
                    </span>
                  </p>
                  <p className="text-[11px] font-medium text-slate-600">
                    Sisa: <strong>{item.qty_sisa} pcs</strong> • Kadaluarsa:{" "}
                    {formatDateID(item.waktu_kadaluarsa)}
                  </p>
                </div>

                {item.source === "PUSAT" &&
                  item.freshness.level === "MERAH" && (
                    <button
                      type="button"
                      onClick={() =>
                        setWasteTarget({
                          batch_id: item.batch_id,
                          kode_batch: item.kode_batch,
                          nama_item: item.nama_item,
                          qty_sisa: item.qty_sisa,
                          hpp_per_unit: item.hpp_per_unit,
                        })
                      }
                      className="flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-rose-600 px-3 text-xs font-extrabold text-white active:bg-rose-700"
                    >
                      <AlertTriangle className="h-4 w-4" />
                      Buang
                    </button>
                  )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Ringkasan Setoran Mitra Hari Berjalan */}
      <section className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-slate-800" />
            <h2 className="text-base font-extrabold text-slate-950">
              Setoran Mitra Hari Ini
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("mitra")}
            className="min-h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-bold text-slate-800"
          >
            Buka Mitra
          </button>
        </div>

        {summary && summary.setoran_mitra_hari_ini.jumlah_setoran > 0 ? (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-2.5 text-center">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-600">
                  Setoran
                </p>
                <p className="text-sm font-extrabold text-slate-950">
                  {summary.setoran_mitra_hari_ini.jumlah_setoran}x
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-600">
                  Masuk Kas
                </p>
                <p className="text-sm font-extrabold text-emerald-700">
                  {formatRupiah(summary.setoran_mitra_hari_ini.total_dibayar)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-600">
                  Tempo
                </p>
                <p className="text-sm font-extrabold text-amber-700">
                  {formatRupiah(summary.setoran_mitra_hari_ini.total_tempo)}
                </p>
              </div>
            </div>

            {summary.setoran_mitra_hari_ini.items.map((st, idx) => (
              <div
                key={st.settlement_id}
                style={staggerStyle(idx)}
                className="catat-stagger-in flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-bold text-slate-950">{st.nama_mitra}</p>
                  <p className="text-slate-600">
                    Laku {st.qty_laku} • Sisa {st.qty_sisa_segar} • Basi{" "}
                    {st.qty_basi}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-extrabold text-slate-950">
                    {formatRupiah(st.total_tagihan)}
                  </p>
                  <span
                    className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                      st.status_bayar === "LUNAS"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {st.status_bayar}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs font-medium text-slate-600">
            Belum ada setoran mitra tercatat hari ini.
          </p>
        )}
      </section>

      <ProductionModal
        open={openProdModal}
        onClose={() => setOpenProdModal(false)}
        products={products}
      />
      <OpexModal
        open={openOpexModal}
        onClose={() => setOpenOpexModal(false)}
      />
      <WasteModal target={wasteTarget} onClose={() => setWasteTarget(null)} />
    </div>
  );
}
