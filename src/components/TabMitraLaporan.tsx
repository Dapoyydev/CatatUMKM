"use client";

import { useEffect, useRef, useState } from "react";
import {
  Calculator,
  Download,
  FileSpreadsheet,
  Pencil,
  Send,
  Upload,
  UserPlus,
} from "lucide-react";
import {
  DistributeModal,
  PartnerFormModal,
  SettleModal,
} from "@/components/PartnerModals";
import {
  apiJson,
  freshnessBadgeClass,
  saveOrShareFile,
} from "@/lib/client-api";
import {
  exportBackupDb,
  exportReportCsv,
  restoreBackupDb,
} from "@/lib/local-router";
import { formatDateID, formatRupiah } from "@/lib/format";
import { useAppStore } from "@/store/useAppStore";
import type {
  ConsolidatedReport,
  PartnerDetail,
  ProductWithStock,
  ReportRange,
} from "@/types";

export function TabMitraLaporan() {
  const {
    refreshKey,
    triggerRefresh,
    showToast,
    mitraSubTab: subTab,
    setMitraSubTab: setSubTab,
  } = useAppStore();
  const [partners, setPartners] = useState<PartnerDetail[]>([]);
  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [range, setRange] = useState<ReportRange>("daily");
  const [report, setReport] = useState<ConsolidatedReport | null>(null);
  const [loading, setLoading] = useState(true);

  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<PartnerDetail | null>(
    null
  );
  const [distributeTarget, setDistributeTarget] =
    useState<PartnerDetail | null>(null);
  const [settleTarget, setSettleTarget] = useState<PartnerDetail | null>(null);
  const [restoring, setRestoring] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [partnersRes, productsRes, reportRes] = await Promise.all([
          apiJson<PartnerDetail[]>("/api/partners"),
          apiJson<ProductWithStock[]>("/api/products"),
          apiJson<ConsolidatedReport>(`/api/reports?range=${range}`),
        ]);
        if (!active) return;
        setPartners(partnersRes);
        setProducts(productsRes);
        setReport(reportRes);
      } catch (err) {
        if (active) {
          showToast(
            err instanceof Error
              ? err.message
              : "Gagal memuat data mitra & laporan.",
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
  }, [range, refreshKey, showToast]);

  async function handlePayTempo(settlementId: number) {
    try {
      await apiJson(`/api/settlements/${settlementId}/pay`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      triggerRefresh();
      showToast("Piutang tempo mitra dilunasi & masuk Saldo Kas!");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal melunasi tempo.",
        "error"
      );
    }
  }

  async function handleRestoreFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (
      !window.confirm(
        `Restore database dari "${file.name}"? Data saat ini akan digantikan oleh isi file backup.`
      )
    ) {
      return;
    }

    setRestoring(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await restoreBackupDb(bytes);
      triggerRefresh();
      showToast("Database berhasil dipulihkan!");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal restore database.",
        "error"
      );
    } finally {
      setRestoring(false);
    }
  }

  async function handleExportCsv() {
    try {
      const { filename, content } = await exportReportCsv(range);
      await saveOrShareFile({
        filename,
        content,
        mimeType: "text/csv;charset=utf-8",
        dialogTitle: "Simpan atau Bagikan Laporan CSV",
      });
      showToast("Laporan CSV siap disimpan / dibagikan.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal mengekspor laporan CSV.",
        "error"
      );
    }
  }

  async function handleBackupDb() {
    try {
      const { filename, bytes } = await exportBackupDb();
      await saveOrShareFile({
        filename,
        content: bytes,
        mimeType: "application/x-sqlite3",
        dialogTitle: "Simpan atau Bagikan Backup Database (.db)",
      });
      showToast("Backup database .db siap disimpan / dibagikan.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal membuat backup .db.",
        "error"
      );
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-200 p-1">
        <button
          type="button"
          onClick={() => setSubTab("MITRA")}
          className={`min-h-11 rounded-lg text-xs font-extrabold transition ${
            subTab === "MITRA"
              ? "bg-slate-950 text-white shadow"
              : "text-slate-700"
          }`}
        >
          Mitra & Distribusi ({partners.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab("LAPORAN")}
          className={`min-h-11 rounded-lg text-xs font-extrabold transition ${
            subTab === "LAPORAN"
              ? "bg-slate-950 text-white shadow"
              : "text-slate-700"
          }`}
        >
          Laporan & Backup HP
        </button>
      </div>

      {subTab === "MITRA" ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-slate-950">
                Daftar Mitra Penjualan
              </h2>
              <p className="text-xs font-medium text-slate-600">
                Beli Putus, Konsinyasi, & Bagi Hasil
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingPartner(null);
                setPartnerModalOpen(true);
              }}
              className="flex min-h-11 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-extrabold text-white"
            >
              <UserPlus className="h-4 w-4" />+ Mitra
            </button>
          </div>

          {loading && partners.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              Memuat mitra...
            </p>
          ) : partners.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
              Belum ada mitra terdaftar. Tekan <strong>+ Mitra</strong> untuk
              menambah lapak/reseller.
            </div>
          ) : (
            partners.map((partner) => {
              const totalStokAktif = partner.active_by_product.reduce(
                (s, i) => s + i.qty_sisa,
                0
              );
              const tempoSettlement = partner.recent_settlements.find(
                (st) => st.status_bayar === "TEMPO"
              );

              return (
                <div
                  key={partner.partner_id}
                  className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-extrabold text-white">
                          {partner.skema.replace("_", " ")}
                        </span>
                        {partner.total_tempo_terhutang > 0 && (
                          <span className="rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                            TEMPO {formatRupiah(partner.total_tempo_terhutang)}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 text-base font-extrabold text-slate-950">
                        {partner.nama_mitra}
                      </h3>
                      {partner.lokasi && (
                        <p className="text-xs font-medium text-slate-600">
                          {partner.lokasi}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPartner(partner);
                        setPartnerModalOpen(true);
                      }}
                      aria-label={`Edit ${partner.nama_mitra}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Stok aktif di lokasi mitra */}
                  {partner.active_by_product.length > 0 && (
                    <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[11px] font-extrabold uppercase text-slate-600">
                        Stok Aktif di Mitra ({totalStokAktif} pcs):
                      </p>
                      {partner.active_by_product.map((item) => (
                        <div
                          key={item.product_id}
                          className="flex items-center justify-between text-xs"
                        >
                          <span className="font-bold text-slate-900">
                            {item.nama_item}: {item.qty_sisa} pcs
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${freshnessBadgeClass(
                              item.worst_freshness.level
                            )}`}
                          >
                            {item.worst_freshness.level} (
                            {item.worst_freshness.ageHours}j)
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Aksi Mitra */}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDistributeTarget(partner)}
                      className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-extrabold text-white active:bg-sky-700"
                    >
                      <Send className="h-4 w-4" />
                      Kirim Stok
                    </button>
                    {partner.skema !== "BELI_PUTUS" ? (
                      <button
                        type="button"
                        disabled={totalStokAktif <= 0}
                        onClick={() => setSettleTarget(partner)}
                        className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-extrabold text-white active:bg-emerald-700 disabled:opacity-40"
                      >
                        <Calculator className="h-4 w-4" />
                        Hitung Setoran
                      </button>
                    ) : tempoSettlement ? (
                      <button
                        type="button"
                        onClick={() =>
                          handlePayTempo(tempoSettlement.settlement_id)
                        }
                        className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-xs font-extrabold text-slate-950"
                      >
                        Lunasi Tempo
                      </button>
                    ) : (
                      <div className="flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500">
                        Beli Putus Langsung
                      </div>
                    )}
                  </div>

                  {partner.skema !== "BELI_PUTUS" && tempoSettlement && (
                    <button
                      type="button"
                      onClick={() =>
                        handlePayTempo(tempoSettlement.settlement_id)
                      }
                      className="mt-2 h-10 w-full rounded-xl bg-amber-400 text-xs font-extrabold text-slate-950"
                    >
                      Lunasi Tempo Terakhir (
                      {formatRupiah(
                        tempoSettlement.total_tagihan -
                          tempoSettlement.total_dibayar
                      )}
                      )
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filter Periode */}
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-white p-1.5 shadow-sm">
            {(
              [
                ["daily", "Harian"],
                ["weekly", "Mingguan"],
                ["monthly", "Bulanan"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`min-h-10 rounded-lg text-xs font-extrabold ${
                  range === key
                    ? "bg-emerald-600 text-white"
                    : "text-slate-700"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {report && (
            <>
              {/* Kartu Laba Rugi Konsolidasi */}
              <div className="rounded-2xl border-2 border-slate-900 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <p className="text-xs font-extrabold uppercase text-slate-500">
                      Total Profit Konsolidasi ({report.label})
                    </p>
                    <p className="text-2xl font-black text-emerald-700">
                      {formatRupiah(report.total_profit_usaha)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-bold text-slate-500">
                      Saldo Kas Riil
                    </p>
                    <p className="text-base font-black text-slate-950">
                      {formatRupiah(report.saldo_kas_riil)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Omzet Lapak Pusat</span>
                    <strong className="text-slate-950">
                      {formatRupiah(report.omzet_pusat)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">
                      HPP Terjual Pusat (FIFO)
                    </span>
                    <strong className="text-rose-700">
                      -{formatRupiah(report.hpp_pusat)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">OPEX Harian</span>
                    <strong className="text-rose-700">
                      -{formatRupiah(report.opex_harian)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Kerugian Waste Pusat</span>
                    <strong className="text-rose-700">
                      -{formatRupiah(report.kerugian_waste_pusat)}
                    </strong>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold">
                    <span>Profit Bersih Pusat</span>
                    <span>{formatRupiah(report.profit_pusat)}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>Profit Semua Mitra</span>
                    <span className="text-emerald-700">
                      {formatRupiah(report.profit_semua_mitra)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5">
                    <span className="text-sky-800 font-bold">
                      Nilai Aset Sisa Stok (Pusat + Mitra)
                    </span>
                    <strong className="text-sky-900">
                      {formatRupiah(report.total_nilai_aset_stok)}
                    </strong>
                  </div>
                  {report.total_piutang_tempo > 0 && (
                    <div className="flex justify-between">
                      <span className="font-bold text-amber-800">
                        Total Piutang Tempo Mitra
                      </span>
                      <strong className="text-amber-900">
                        {formatRupiah(report.total_piutang_tempo)}
                      </strong>
                    </div>
                  )}
                </div>
              </div>

              {/* Panel Keamanan Data HP (FR-12) */}
              <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-extrabold text-slate-950">
                  Ekspor & Keamanan Data Lokal
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Unduh laporan Excel (.csv), backup utuh SQLite (.db), atau
                  pulihkan dari file backup.
                </p>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-extrabold text-white"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    Ekspor CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleBackupDb}
                    className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-extrabold text-white"
                  >
                    <Download className="h-4 w-4" />
                    Backup .db
                  </button>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-slate-900 bg-white px-3 text-xs font-extrabold text-slate-950"
                  >
                    <Upload className="h-4 w-4" />
                    {restoring ? "Memulihkan..." : "Restore .db"}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".db,.sqlite,.sqlite3,application/octet-stream,*/*"
                    onChange={handleRestoreFile}
                    className="hidden"
                  />
                </div>
              </div>

              {/* Riwayat Arus Kas */}
              <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="mb-2 text-sm font-extrabold text-slate-950">
                  Mutasi Cash Ledger ({report.ledger_entries.length})
                </h3>
                {report.ledger_entries.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada mutasi kas di periode ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {report.ledger_entries.slice(0, 20).map((row) => (
                      <div
                        key={row.ledger_id}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="truncate font-bold text-slate-900">
                            {row.catatan || row.kategori}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {row.kategori} • {formatDateID(row.waktu_catat)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 font-extrabold ${
                            row.tipe === "IN"
                              ? "text-emerald-700"
                              : "text-rose-700"
                          }`}
                        >
                          {row.tipe === "IN" ? "+" : "-"}
                          {formatRupiah(row.nominal)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      <PartnerFormModal
        open={partnerModalOpen}
        partner={editingPartner}
        products={products}
        onClose={() => setPartnerModalOpen(false)}
      />
      <DistributeModal
        partner={distributeTarget}
        products={products}
        onClose={() => setDistributeTarget(null)}
      />
      <SettleModal
        partner={settleTarget}
        onClose={() => setSettleTarget(null)}
      />
    </div>
  );
}
