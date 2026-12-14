"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { apiJson } from "@/lib/client-api";
import { formatHpp, formatRupiah } from "@/lib/format";
import { useAppStore } from "@/store/useAppStore";
import type { FreshnessRadarItem, Product, ProductWithStock } from "@/types";

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl">
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-lg font-extrabold text-slate-950">{title}</h3>
            {subtitle && (
              <p className="text-xs font-medium text-slate-600">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-100 text-slate-800 active:bg-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const OPEX_CHIPS = [
  "Gas LPG",
  "Minyak Goreng",
  "Saos & Sambal",
  "Kecap & Bumbu",
  "Plastik & Kemasan",
  "Es Batu / Listrik",
];

// ============================================================================
// MODAL PRODUKSI PAGI (TUNGGAL & CAMPURAN ALOKASI NILAI JUAL)
// ============================================================================

export function ProductionModal({
  open,
  onClose,
  products,
}: {
  open: boolean;
  onClose: () => void;
  products: ProductWithStock[];
}) {
  const { triggerRefresh, showToast } = useAppStore();
  const [mode, setMode] = useState<"SINGLE" | "MIXED">("SINGLE");
  const [singleProductId, setSingleProductId] = useState<number>(0);
  const [singleQty, setSingleQty] = useState("");
  const [singleModal, setSingleModal] = useState("");
  const [mixedModal, setMixedModal] = useState("");
  const [mixedRows, setMixedRows] = useState<
    Record<number, { checked: boolean; qty: string; tambahan: string }>
  >({});
  const [fallbackProducts, setFallbackProducts] = useState<ProductWithStock[]>(
    []
  );
  const [submitting, setSubmitting] = useState(false);

  const effectiveProducts =
    products.length > 0 ? products : fallbackProducts;

  useEffect(() => {
    if (!open || products.length > 0) return;
    let active = true;
    apiJson<ProductWithStock[]>("/api/products")
      .then((data) => {
        if (active) setFallbackProducts(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, products.length]);

  useEffect(() => {
    if (!open) return;
    setSingleQty("");
    setSingleModal("");
    setMixedModal("");
  }, [open]);

  useEffect(() => {
    if (!open || effectiveProducts.length === 0) return;
    setSingleProductId((prev) =>
      effectiveProducts.some((p) => p.product_id === prev)
        ? prev
        : effectiveProducts[0].product_id
    );
    setMixedRows((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const initial: Record<
        number,
        { checked: boolean; qty: string; tambahan: string }
      > = {};
      effectiveProducts.forEach((p, idx) => {
        initial[p.product_id] = {
          checked: idx < 2,
          qty: "",
          tambahan: "0",
        };
      });
      return initial;
    });
  }, [open, effectiveProducts]);

  if (!open) return null;

  const singleQtyNum = Number(singleQty) || 0;
  const singleModalNum = Number(singleModal) || 0;
  const previewSingleHpp =
    singleQtyNum > 0 && singleModalNum > 0 ? singleModalNum / singleQtyNum : 0;

  // Hitung preview campuran (Section 3.3.B)
  const mixedModalNum = Number(mixedModal) || 0;
  const activeMixed = effectiveProducts
    .map((p) => {
      const row = mixedRows[p.product_id];
      const qty = Number(row?.qty) || 0;
      const tambahan = Number(row?.tambahan) || 0;
      return {
        product: p,
        checked: Boolean(row?.checked),
        qty,
        tambahan,
        nilaiJual: qty * p.harga_jual_default,
      };
    })
    .filter((r) => r.checked);

  const totalNilaiJualMixed = activeMixed.reduce(
    (s, r) => s + r.nilaiJual,
    0
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === "SINGLE") {
        await apiJson("/api/batches", {
          method: "POST",
          body: JSON.stringify({
            mode: "SINGLE",
            product_id: singleProductId,
            qty_awal: Number(singleQty),
            total_modal_bahan: Number(singleModal),
          }),
        });
      } else {
        const items = activeMixed
          .filter((r) => r.qty > 0)
          .map((r) => ({
            product_id: r.product.product_id,
            qty_awal: r.qty,
            bahan_tambahan_khusus: r.tambahan,
          }));
        await apiJson("/api/batches", {
          method: "POST",
          body: JSON.stringify({
            mode: "MIXED",
            total_modal_adonan: Number(mixedModal),
            items,
          }),
        });
      }
      triggerRefresh();
      showToast("Batch produksi pagi tersimpan & HPP terkunci!");
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal menyimpan produksi.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title="Produksi Pagi Baru"
      subtitle="Kunci HPP per unit & timer kesegaran 72 jam otomatis"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode("SINGLE")}
            className={`min-h-11 rounded-lg px-3 text-sm font-bold transition ${
              mode === "SINGLE"
                ? "bg-slate-900 text-white shadow"
                : "text-slate-700"
            }`}
          >
            1 Adonan = 1 Produk
          </button>
          <button
            type="button"
            onClick={() => setMode("MIXED")}
            className={`min-h-11 rounded-lg px-3 text-sm font-bold transition ${
              mode === "MIXED"
                ? "bg-slate-900 text-white shadow"
                : "text-slate-700"
            }`}
          >
            Adonan Campuran
          </button>
        </div>

        {mode === "SINGLE" ? (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                Produk
              </label>
              <select
                value={singleProductId}
                onChange={(e) => setSingleProductId(Number(e.target.value))}
                className="h-12 w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base font-bold text-slate-950 focus:border-emerald-600 focus:outline-none"
              >
                {effectiveProducts.map((p) => (
                  <option key={p.product_id} value={p.product_id}>
                    {p.nama_item} (Jual {formatRupiah(p.harga_jual_default)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                  Qty Layak Jual
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  inputMode="numeric"
                  placeholder="cth: 200"
                  value={singleQty}
                  onChange={(e) => setSingleQty(e.target.value)}
                  className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-base font-bold text-slate-950 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                  Total Modal Bahan (Rp)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  inputMode="numeric"
                  placeholder="cth: 120000"
                  value={singleModal}
                  onChange={(e) => setSingleModal(e.target.value)}
                  className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-base font-bold text-slate-950 focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50 p-3">
              <p className="text-xs font-semibold text-emerald-800">
                Kalkulasi Otomatis HPP per Unit
              </p>
              <p className="text-xl font-extrabold text-emerald-950">
                {previewSingleHpp > 0 ? formatHpp(previewSingleHpp) : "Rp 0"} / pcs
              </p>
              <p className="text-[11px] text-emerald-800">
                Kas keluar belanja bahan akan dicatat ke Cash Ledger secara atomik.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                Total Modal Adonan Induk (Rp)
              </label>
              <input
                type="number"
                min={1}
                required
                inputMode="numeric"
                placeholder="cth: 150000"
                value={mixedModal}
                onChange={(e) => setMixedModal(e.target.value)}
                className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-base font-bold text-slate-950 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase text-slate-700">
                Produk Turunan (Minimal 2)
              </p>
              {effectiveProducts.map((p) => {
                const row = mixedRows[p.product_id] ?? {
                  checked: false,
                  qty: "",
                  tambahan: "0",
                };
                const qtyNum = Number(row.qty) || 0;
                const tambahanNum = Number(row.tambahan) || 0;
                const nilaiJual = qtyNum * p.harga_jual_default;
                const modalAlokasi =
                  totalNilaiJualMixed > 0 && row.checked
                    ? mixedModalNum * (nilaiJual / totalNilaiJualMixed)
                    : 0;
                const hppPreview =
                  qtyNum > 0 ? (modalAlokasi + tambahanNum) / qtyNum : 0;

                return (
                  <div
                    key={p.product_id}
                    className={`rounded-xl border-2 p-3 ${
                      row.checked
                        ? "border-slate-900 bg-slate-50"
                        : "border-slate-200 bg-white opacity-75"
                    }`}
                  >
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-bold text-slate-950">
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={(e) =>
                            setMixedRows((prev) => ({
                              ...prev,
                              [p.product_id]: {
                                ...row,
                                checked: e.target.checked,
                              },
                            }))
                          }
                          className="h-5 w-5 accent-slate-900"
                        />
                        {p.nama_item}
                      </span>
                      <span className="text-xs font-semibold text-slate-600">
                        Jual {formatRupiah(p.harga_jual_default)}
                      </span>
                    </label>

                    {row.checked && (
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[11px] font-semibold text-slate-600">
                            Qty Produksi
                          </span>
                          <input
                            type="number"
                            min={1}
                            required
                            inputMode="numeric"
                            placeholder="Qty"
                            value={row.qty}
                            onChange={(e) =>
                              setMixedRows((prev) => ({
                                ...prev,
                                [p.product_id]: { ...row, qty: e.target.value },
                              }))
                            }
                            className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-bold"
                          />
                        </div>
                        <div>
                          <span className="text-[11px] font-semibold text-slate-600">
                            Bahan Tambahan (Rp)
                          </span>
                          <input
                            type="number"
                            min={0}
                            inputMode="numeric"
                            placeholder="0"
                            value={row.tambahan}
                            onChange={(e) =>
                              setMixedRows((prev) => ({
                                ...prev,
                                [p.product_id]: {
                                  ...row,
                                  tambahan: e.target.value,
                                },
                              }))
                            }
                            className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-bold"
                          />
                        </div>
                        {hppPreview > 0 && (
                          <p className="col-span-2 text-xs font-bold text-emerald-800">
                            Alokasi HPP: {formatHpp(hppPreview)} / pcs
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="h-13 w-full rounded-xl bg-emerald-600 text-base font-extrabold text-white shadow-md active:bg-emerald-700 disabled:opacity-50"
        >
          {submitting ? "Menyimpan..." : "Simpan Batch Produksi"}
        </button>
      </form>
    </ModalShell>
  );
}

// ============================================================================
// MODAL CATAT OPEX HARIAN (FR-07)
// ============================================================================

export function OpexModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { triggerRefresh, showToast } = useAppStore();
  const [nominal, setNominal] = useState("");
  const [catatan, setCatatan] = useState("Gas LPG");
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiJson("/api/opex", {
        method: "POST",
        body: JSON.stringify({
          nominal: Number(nominal),
          catatan,
        }),
      });
      setNominal("");
      triggerRefresh();
      showToast("OPEX harian tercatat & memotong Saldo Kas + Laba Bersih.");
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal mencatat OPEX.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title="Catat Pengeluaran Operasional (OPEX)"
      subtitle="Biaya pendukung harian: gas, minyak, saos, plastik kemasan"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-bold uppercase text-slate-700">
            Pilih Kategori Cepat
          </label>
          <div className="flex flex-wrap gap-2">
            {OPEX_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setCatatan(chip)}
                className={`min-h-10 rounded-full border px-3 text-xs font-bold ${
                  catatan === chip
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-300 bg-slate-100 text-slate-800"
                }`}
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
            Keterangan Pengeluaran
          </label>
          <input
            type="text"
            required
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-base font-bold text-slate-950 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
            Nominal (Rp)
          </label>
          <input
            type="number"
            min={1}
            required
            inputMode="numeric"
            placeholder="cth: 22000"
            value={nominal}
            onChange={(e) => setNominal(e.target.value)}
            className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-lg font-extrabold text-slate-950 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="h-13 w-full rounded-xl bg-rose-600 text-base font-extrabold text-white shadow-md active:bg-rose-700 disabled:opacity-50"
        >
          {submitting ? "Menyimpan..." : "Simpan Pengeluaran OPEX"}
        </button>
      </form>
    </ModalShell>
  );
}

// ============================================================================
// MODAL BUANG STOK BASI / WASTE (FR-06)
// ============================================================================

export function WasteModal({
  target,
  onClose,
}: {
  target: {
    batch_id: number;
    kode_batch: string;
    nama_item: string;
    qty_sisa: number;
    hpp_per_unit: number;
  } | null;
  onClose: () => void;
}) {
  const { triggerRefresh, showToast } = useAppStore();
  const [qtyBasi, setQtyBasi] = useState("");
  const [catatan, setCatatan] = useState("Kadaluwarsa (>72 jam) / Rusak");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (target) {
      setQtyBasi(String(target.qty_sisa));
      setCatatan("Kadaluwarsa (>72 jam) / Rusak");
    }
  }, [target]);

  if (!target) return null;

  const qtyNum = Number(qtyBasi) || 0;
  const estRugi = Math.round(qtyNum * target.hpp_per_unit);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setSubmitting(true);
    try {
      await apiJson(`/api/batches/${target.batch_id}/waste`, {
        method: "POST",
        body: JSON.stringify({
          qty_basi: qtyNum,
          catatan,
        }),
      });
      triggerRefresh();
      showToast(
        `Waste ${target.kode_batch} tercatat (rugi HPP ${formatRupiah(estRugi)}, kas tunai tidak terpotong).`
      );
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal mencatat waste.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title="Eksekusi Stok Basi / Waste"
      subtitle={`${target.kode_batch} — ${target.nama_item} (Sisa Pusat: ${target.qty_sisa})`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-950">
          Catatan: Pembuangan stok basi hanya memotong laba bersih berdasarkan HPP
          dan <strong>tidak memotong Saldo Kas Riil</strong>.
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
            Jumlah Dibuang (maks {target.qty_sisa})
          </label>
          <input
            type="number"
            min={1}
            max={target.qty_sisa}
            required
            inputMode="numeric"
            value={qtyBasi}
            onChange={(e) => setQtyBasi(e.target.value)}
            className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-lg font-extrabold text-slate-950"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
            Alasan / Catatan
          </label>
          <input
            type="text"
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-sm font-bold text-slate-950"
          />
        </div>

        <div className="rounded-xl bg-rose-50 p-3 text-rose-950">
          <p className="text-xs font-semibold">Estimasi Kerugian Waste (HPP):</p>
          <p className="text-xl font-extrabold">{formatRupiah(estRugi)}</p>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="h-13 w-full rounded-xl bg-rose-600 text-base font-extrabold text-white shadow active:bg-rose-700 disabled:opacity-50"
        >
          {submitting ? "Memproses..." : "Konfirmasi Buang Basi"}
        </button>
      </form>
    </ModalShell>
  );
}

// ============================================================================
// MODAL KELOLA PRODUK (TAMBAH / EDIT HARGA & BATAS SIMPAN)
// ============================================================================

export function ProductModal({
  open,
  onClose,
  products,
}: {
  open: boolean;
  onClose: () => void;
  products: Product[];
}) {
  const { triggerRefresh, showToast } = useAppStore();
  const [nama, setNama] = useState("");
  const [harga, setHarga] = useState("1000");
  const [batasJam, setBatasJam] = useState("72");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  function startEdit(p: Product) {
    setEditingId(p.product_id);
    setNama(p.nama_item);
    setHarga(String(p.harga_jual_default));
    setBatasJam(String(p.batas_simpan_jam));
  }

  function resetForm() {
    setEditingId(null);
    setNama("");
    setHarga("1000");
    setBatasJam("72");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingId) {
        await apiJson(`/api/products/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify({
            nama_item: nama,
            harga_jual_default: Number(harga),
            batas_simpan_jam: Number(batasJam),
          }),
        });
        showToast("Produk diperbarui.");
      } else {
        await apiJson("/api/products", {
          method: "POST",
          body: JSON.stringify({
            nama_item: nama,
            harga_jual_default: Number(harga),
            batas_simpan_jam: Number(batasJam),
          }),
        });
        showToast("Produk baru ditambahkan.");
      }
      resetForm();
      triggerRefresh();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal menyimpan produk.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title="Master Produk Kuliner"
      subtitle="Atur item jual, harga default, dan batas kesegaran (jam)"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="mb-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
        <p className="text-xs font-extrabold uppercase text-slate-700">
          {editingId ? "Edit Produk" : "Tambah Produk Baru"}
        </p>
        <input
          type="text"
          required
          placeholder="Nama item (cth: Sempol Telur)"
          value={nama}
          onChange={(e) => setNama(e.target.value)}
          className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold"
        />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="text-[11px] font-semibold text-slate-600">
              Harga Jual (Rp)
            </span>
            <input
              type="number"
              min={1}
              required
              inputMode="numeric"
              value={harga}
              onChange={(e) => setHarga(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold"
            />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-slate-600">
              Batas Simpan (Jam)
            </span>
            <input
              type="number"
              min={1}
              required
              inputMode="numeric"
              value={batasJam}
              onChange={(e) => setBatasJam(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold"
            />
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={submitting}
            className="h-11 flex-1 rounded-xl bg-slate-900 text-sm font-bold text-white"
          >
            {editingId ? "Simpan Perubahan" : "Tambah Produk"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold"
            >
              Batal
            </button>
          )}
        </div>
      </form>

      <div className="space-y-2">
        {products.map((p) => (
          <div
            key={p.product_id}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3"
          >
            <div>
              <p className="font-bold text-slate-950">{p.nama_item}</p>
              <p className="text-xs text-slate-600">
                {formatRupiah(p.harga_jual_default)} • Batas {p.batas_simpan_jam} jam
              </p>
            </div>
            <button
              type="button"
              onClick={() => startEdit(p)}
              className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-800"
            >
              Edit
            </button>
          </div>
        ))}
      </div>
    </ModalShell>
  );
}

export type WasteTargetFromRadar = Pick<
  FreshnessRadarItem,
  "batch_id" | "kode_batch" | "nama_item" | "qty_sisa" | "hpp_per_unit"
>;
