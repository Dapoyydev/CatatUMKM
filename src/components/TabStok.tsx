"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, PlusCircle, Trash2 } from "lucide-react";
import {
  ProductionModal,
  WasteModal,
  type WasteTargetFromRadar,
} from "@/components/Modals";
import { apiJson, freshnessBadgeClass } from "@/lib/client-api";
import { formatDateID, formatHpp, formatRupiah } from "@/lib/format";
import { useAppStore } from "@/store/useAppStore";
import type { BatchDetail, ProductWithStock, WasteLog } from "@/types";

export function TabStok() {
  const { refreshKey, showToast } = useAppStore();
  const [filter, setFilter] = useState<"ACTIVE" | "ALL" | "WASTE">("ACTIVE");
  const [batches, setBatches] = useState<BatchDetail[]>([]);
  const [wasteHistory, setWasteHistory] = useState<WasteLog[]>([]);
  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [loading, setLoading] = useState(true);

  const [openProdModal, setOpenProdModal] = useState(false);
  const [wasteTarget, setWasteTarget] = useState<WasteTargetFromRadar | null>(
    null
  );

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const statusParam = filter === "ACTIVE" ? "ACTIVE" : "ALL";
        const [batchRes, prodRes] = await Promise.all([
          apiJson<{ batches: BatchDetail[]; waste_history: WasteLog[] }>(
            `/api/batches?status=${statusParam}`
          ),
          apiJson<ProductWithStock[]>("/api/products"),
        ]);
        if (!active) return;
        setBatches(batchRes.batches);
        setWasteHistory(batchRes.waste_history);
        setProducts(prodRes);
      } catch (err) {
        if (active) {
          showToast(
            err instanceof Error ? err.message : "Gagal memuat batch stok.",
            "error"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [filter, refreshKey, showToast]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-slate-950">
            Stok & Batch FIFO
          </h2>
          <p className="text-xs font-medium text-slate-600">
            Lacak HPP terkunci, distribusi mitra, & eksekusi basi
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpenProdModal(true)}
          className="flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-extrabold text-white shadow-sm active:bg-emerald-700"
        >
          <PlusCircle className="h-4 w-4" />+ Produksi
        </button>
      </div>

      {/* Sub-filter */}
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-200 p-1">
        {(
          [
            ["ACTIVE", "Batch Aktif"],
            ["ALL", "Semua Batch"],
            ["WASTE", "Riwayat Waste"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`min-h-10 rounded-lg text-xs font-extrabold transition ${
              filter === key
                ? "bg-slate-950 text-white shadow"
                : "text-slate-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="py-6 text-center text-sm font-medium text-slate-500">
          Memuat data batch...
        </p>
      ) : filter === "WASTE" ? (
        wasteHistory.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
            Belum ada catatan stok basi (waste).
          </div>
        ) : (
          <div className="space-y-2.5">
            {wasteHistory.map((w) => (
              <div
                key={w.waste_id}
                className="rounded-2xl border border-rose-200 bg-white p-3.5 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-slate-950">
                    {w.nama_item} ({w.kode_batch})
                  </span>
                  <span className="text-sm font-black text-rose-700">
                    -{formatRupiah(w.total_kerugian)}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-slate-600">
                  Dibuang: <strong>{w.qty_basi} pcs</strong> • HPP{" "}
                  {formatHpp(w.hpp_per_unit)} • {formatDateID(w.waktu_buang)}
                </p>
                {w.catatan && (
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {w.catatan}
                  </p>
                )}
              </div>
            ))}
          </div>
        )
      ) : batches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
          Tidak ada batch pada filter ini.
        </div>
      ) : (
        <div className="space-y-3">
          {batches.map((b) => (
            <div
              key={b.batch_id}
              className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-extrabold text-white">
                      {b.kode_batch}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${freshnessBadgeClass(
                        b.freshness.level
                      )}`}
                    >
                      {b.freshness.label}
                    </span>
                    {b.status !== "ACTIVE" && (
                      <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                        {b.status}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-base font-extrabold text-slate-950">
                    {b.nama_item}
                  </h3>
                  <p className="text-xs font-medium text-slate-600">
                    Produksi: {formatDateID(b.waktu_produksi)}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-[11px] font-bold uppercase text-slate-500">
                    HPP / unit
                  </p>
                  <p className="text-base font-black text-emerald-700">
                    {formatHpp(b.hpp_per_unit)}
                  </p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-2.5 text-center text-xs">
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-500">
                    Qty Awal
                  </span>
                  <strong className="text-slate-950">{b.qty_awal}</strong>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-500">
                    Sisa Pusat
                  </span>
                  <strong className="text-slate-950">{b.qty_sisa_pusat}</strong>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-500">
                    Modal Batch
                  </span>
                  <strong className="text-slate-950">
                    {formatRupiah(b.total_modal_bahan)}
                  </strong>
                </div>
              </div>

              {/* Pelacakan Distribusi ke Mitra */}
              {b.distributions.length > 0 && (
                <div className="mt-2.5 space-y-1 border-t border-slate-200 pt-2.5">
                  <p className="text-[11px] font-extrabold uppercase text-slate-600">
                    Distribusi ke Mitra:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {b.distributions.map((d) => (
                      <span
                        key={d.loc_stock_id}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-800"
                      >
                        {d.nama_mitra}: Kirim {d.qty_kirim} / Sisa {d.qty_sisa} (
                        {d.status})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {b.qty_sisa_pusat > 0 && (
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setWasteTarget({
                        batch_id: b.batch_id,
                        kode_batch: b.kode_batch,
                        nama_item: b.nama_item,
                        qty_sisa: b.qty_sisa_pusat,
                        hpp_per_unit: b.hpp_per_unit,
                      })
                    }
                    className={`flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold ${
                      b.freshness.level === "MERAH"
                        ? "bg-rose-600 text-white"
                        : "border border-rose-300 bg-rose-50 text-rose-800"
                    }`}
                  >
                    {b.freshness.level === "MERAH" ? (
                      <AlertTriangle className="h-4 w-4" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                    Buang Basi
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ProductionModal
        open={openProdModal}
        onClose={() => setOpenProdModal(false)}
        products={products}
      />
      <WasteModal target={wasteTarget} onClose={() => setWasteTarget(null)} />
    </div>
  );
}
