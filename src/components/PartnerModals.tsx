"use client";

import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { apiJson } from "@/lib/client-api";
import { formatRupiah } from "@/lib/format";
import { useAppStore } from "@/store/useAppStore";
import type {
  PartnerDetail,
  PartnerSchema,
  ProductWithStock,
  SettlementPayStatus,
} from "@/types";

function ModalFrame({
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
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-100 text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ============================================================================
// MODAL MASTER MITRA & HARGA KHUSUS (FR-08)
// ============================================================================

export function PartnerFormModal({
  open,
  partner,
  products,
  onClose,
}: {
  open: boolean;
  partner: PartnerDetail | null;
  products: ProductWithStock[];
  onClose: () => void;
}) {
  const { triggerRefresh, showToast } = useAppStore();
  const [nama, setNama] = useState("");
  const [lokasi, setLokasi] = useState("");
  const [skema, setSkema] = useState<PartnerSchema>("KONSINYASI");
  const [persenBagiHasil, setPersenBagiHasil] = useState("60");
  const [persenTanggungWaste, setPersenTanggungWaste] = useState("100");
  const [prices, setPrices] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (partner) {
      setNama(partner.nama_mitra);
      setLokasi(partner.lokasi ?? "");
      setSkema(partner.skema);
      setPersenBagiHasil(String(partner.persen_bagi_hasil));
      setPersenTanggungWaste(String(partner.persen_tanggung_waste));
      const map: Record<number, string> = {};
      for (const pr of partner.pricing) {
        map[pr.product_id] = String(pr.harga_mitra);
      }
      setPrices(map);
    } else {
      setNama("");
      setLokasi("");
      setSkema("KONSINYASI");
      setPersenBagiHasil("60");
      setPersenTanggungWaste("100");
      const map: Record<number, string> = {};
      for (const p of products) {
        map[p.product_id] = String(
          Math.max(500, Math.round(p.harga_jual_default * 0.8))
        );
      }
      setPrices(map);
    }
  }, [open, partner, products]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const pricingPayload = products.map((p) => ({
        product_id: p.product_id,
        harga_mitra: Number(prices[p.product_id] || p.harga_jual_default),
      }));
      const payload = {
        nama_mitra: nama,
        lokasi,
        skema,
        persen_bagi_hasil: skema === "BAGI_HASIL" ? Number(persenBagiHasil) : 0,
        persen_tanggung_waste:
          skema === "KONSINYASI" ? Number(persenTanggungWaste) : 100,
        pricing: pricingPayload,
      };

      if (partner) {
        await apiJson(`/api/partners/${partner.partner_id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Profil mitra diperbarui.");
      } else {
        await apiJson("/api/partners", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Mitra baru berhasil ditambahkan.");
      }
      triggerRefresh();
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal menyimpan data mitra.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title={partner ? `Edit Mitra: ${partner.nama_mitra}` : "Tambah Mitra Baru"}
      subtitle="Atur skema kerja sama dan harga khusus mitra per produk"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
              Nama Mitra / Lapak
            </label>
            <input
              type="text"
              required
              placeholder="cth: Warung Pak Budi"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-sm font-bold"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
              Lokasi
            </label>
            <input
              type="text"
              placeholder="cth: Depan SD 02"
              value={lokasi}
              onChange={(e) => setLokasi(e.target.value)}
              className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-sm font-bold"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
            Skema Kerja Sama
          </label>
          <select
            value={skema}
            onChange={(e) => setSkema(e.target.value as PartnerSchema)}
            className="h-12 w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-sm font-bold"
          >
            <option value="KONSINYASI">KONSINYASI (Titip Jual)</option>
            <option value="BELI_PUTUS">BELI PUTUS (Reseller)</option>
            <option value="BAGI_HASIL">BAGI HASIL (Profit Sharing)</option>
          </select>
        </div>

        {skema === "KONSINYASI" && (
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
              % Tanggungan Waste Pusat (0 - 100%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              value={persenTanggungWaste}
              onChange={(e) => setPersenTanggungWaste(e.target.value)}
              className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-sm font-bold"
            />
          </div>
        )}

        {skema === "BAGI_HASIL" && (
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
              % Porsi Profit untuk Pusat (0 - 100%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              value={persenBagiHasil}
              onChange={(e) => setPersenBagiHasil(e.target.value)}
              className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-sm font-bold"
            />
          </div>
        )}

        <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-extrabold uppercase text-slate-700">
            {skema === "BAGI_HASIL"
              ? "Harga Jual di Lapak Mitra"
              : "Harga Khusus Mitra per Item"}
          </p>
          {products.map((p) => (
            <div
              key={p.product_id}
              className="flex items-center justify-between gap-3"
            >
              <div className="text-sm font-bold text-slate-900">
                {p.nama_item}
                <span className="block text-[11px] font-medium text-slate-500">
                  Default: {formatRupiah(p.harga_jual_default)}
                </span>
              </div>
              <input
                type="number"
                min={1}
                required
                inputMode="numeric"
                value={prices[p.product_id] ?? String(p.harga_jual_default)}
                onChange={(e) =>
                  setPrices((prev) => ({
                    ...prev,
                    [p.product_id]: e.target.value,
                  }))
                }
                className="h-11 w-32 rounded-xl border border-slate-300 bg-white px-3 text-right text-sm font-extrabold"
              />
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="h-13 w-full rounded-xl bg-slate-900 text-base font-extrabold text-white"
        >
          {submitting ? "Menyimpan..." : "Simpan Mitra"}
        </button>
      </form>
    </ModalFrame>
  );
}

// ============================================================================
// MODAL KIRIM STOK FIFO KE MITRA (FR-09)
// ============================================================================

export function DistributeModal({
  partner,
  products,
  onClose,
}: {
  partner: PartnerDetail | null;
  products: ProductWithStock[];
  onClose: () => void;
}) {
  const { triggerRefresh, showToast } = useAppStore();
  const [qtys, setQtys] = useState<Record<number, string>>({});
  const [statusBayar, setStatusBayar] = useState<SettlementPayStatus>("LUNAS");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (partner) {
      setQtys({});
      setStatusBayar("LUNAS");
    }
  }, [partner]);

  if (!partner) return null;

  const selectedItems = products
    .map((p) => {
      const qty = Number(qtys[p.product_id]) || 0;
      const hargaMitra =
        partner.pricing.find((pr) => pr.product_id === p.product_id)
          ?.harga_mitra ?? p.harga_jual_default;
      return { product: p, qty, hargaMitra };
    })
    .filter((i) => i.qty > 0);

  const totalTagihanBeliPutus = selectedItems.reduce(
    (s, i) => s + i.qty * i.hargaMitra,
    0
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!partner || selectedItems.length === 0) {
      showToast("Isi jumlah kirim minimal untuk 1 produk.", "error");
      return;
    }
    setSubmitting(true);
    try {
      await apiJson(`/api/partners/${partner.partner_id}/distribute`, {
        method: "POST",
        body: JSON.stringify({
          items: selectedItems.map((i) => ({
            product_id: i.product.product_id,
            quantity: i.qty,
          })),
          ...(partner.skema === "BELI_PUTUS"
            ? {
                status_bayar: statusBayar,
                total_dibayar:
                  statusBayar === "LUNAS" ? totalTagihanBeliPutus : 0,
              }
            : {}),
        }),
      });
      triggerRefresh();
      showToast(
        `Stok FIFO dikirim ke ${partner.nama_mitra} (umur 72j batch asli diwariskan).`
      );
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal mendistribusikan stok.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title={`Kirim Stok ke ${partner.nama_mitra}`}
      subtitle={`Skema: ${partner.skema.replace("_", " ")} • Mengambil batch terlama pusat (FIFO)`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          {products.map((p) => {
            const hargaMitra =
              partner.pricing.find((pr) => pr.product_id === p.product_id)
                ?.harga_mitra ?? p.harga_jual_default;
            return (
              <div
                key={p.product_id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <div>
                  <p className="font-bold text-slate-950">{p.nama_item}</p>
                  <p className="text-xs text-slate-600">
                    Stok Pusat: <strong>{p.stok_pusat_aktif}</strong> • Harga Mitra:{" "}
                    {formatRupiah(hargaMitra)}
                  </p>
                </div>
                <input
                  type="number"
                  min={0}
                  max={p.stok_pusat_aktif}
                  inputMode="numeric"
                  placeholder="0"
                  value={qtys[p.product_id] ?? ""}
                  onChange={(e) =>
                    setQtys((prev) => ({
                      ...prev,
                      [p.product_id]: e.target.value,
                    }))
                  }
                  className="h-12 w-24 rounded-xl border-2 border-slate-300 bg-white px-3 text-center text-base font-extrabold"
                />
              </div>
            );
          })}
        </div>

        {partner.skema === "BELI_PUTUS" && selectedItems.length > 0 && (
          <div className="space-y-2 rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-900">
                Tagihan Beli Putus
              </span>
              <span className="text-lg font-extrabold text-emerald-950">
                {formatRupiah(totalTagihanBeliPutus)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(["LUNAS", "TEMPO"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusBayar(st)}
                  className={`h-11 rounded-xl border text-xs font-extrabold ${
                    statusBayar === st
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-800"
                  }`}
                >
                  {st === "LUNAS" ? "Bayar Lunas Sekarang" : "Catat Tempo (Hutang)"}
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || selectedItems.length === 0}
          className="h-13 w-full rounded-xl bg-emerald-600 text-base font-extrabold text-white disabled:opacity-50"
        >
          {submitting ? "Mengirim..." : "Konfirmasi Kirim Stok FIFO"}
        </button>
      </form>
    </ModalFrame>
  );
}

// ============================================================================
// MODAL KALKULATOR SETORAN & TUTUP LAPAK MITRA + STRUK WA (FR-10)
// ============================================================================

export function SettleModal({
  partner,
  onClose,
}: {
  partner: PartnerDetail | null;
  onClose: () => void;
}) {
  const { triggerRefresh, showToast } = useAppStore();
  const [inputs, setInputs] = useState<
    Record<number, { sisa: string; basi: string }>
  >({});
  const [opexLapak, setOpexLapak] = useState("0");
  const [statusBayar, setStatusBayar] = useState<SettlementPayStatus>("LUNAS");
  const [dibayar, setDibayar] = useState("");
  const [waReceipt, setWaReceipt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!partner) return;
    const init: Record<number, { sisa: string; basi: string }> = {};
    for (const item of partner.active_by_product) {
      init[item.product_id] = {
        sisa: item.worst_freshness.isExpired ? "0" : "0",
        basi: item.worst_freshness.isExpired ? String(item.qty_sisa) : "0",
      };
    }
    setInputs(init);
    setOpexLapak("0");
    setStatusBayar("LUNAS");
    setDibayar("");
    setWaReceipt(null);
    setCopied(false);
  }, [partner]);

  if (!partner) return null;

  // Preview perhitungan live
  let totalLaku = 0;
  let totalTagihanPreview = 0;
  let totalOmzetPreview = 0;
  let totalHppEst = 0;

  for (const item of partner.active_by_product) {
    const row = inputs[item.product_id] ?? { sisa: "0", basi: "0" };
    const sisa = Math.max(0, Number(row.sisa) || 0);
    const basi = Math.max(0, Number(row.basi) || 0);
    const laku = Math.max(0, item.qty_sisa - sisa - basi);
    const avgHpp = item.qty_sisa > 0 ? item.nilai_aset_hpp / item.qty_sisa : 0;
    totalLaku += laku;
    totalTagihanPreview += laku * item.harga_mitra;
    totalOmzetPreview += laku * item.harga_mitra;
    totalHppEst += (laku + basi) * avgHpp;
  }

  const opexNum = Math.max(0, Number(opexLapak) || 0);
  const previewTagihanAkhir =
    partner.skema === "KONSINYASI"
      ? totalTagihanPreview
      : Math.max(
          0,
          Math.round(
            totalHppEst +
              (totalOmzetPreview - totalHppEst - opexNum) *
                (partner.persen_bagi_hasil / 100)
          )
        );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!partner) return;
    setSubmitting(true);
    try {
      const payloadItems = partner.active_by_product.map((item) => {
        const row = inputs[item.product_id] ?? { sisa: "0", basi: "0" };
        return {
          product_id: item.product_id,
          qty_sisa_segar: Number(row.sisa) || 0,
          qty_basi: Number(row.basi) || 0,
        };
      });

      const res = await apiJson<{ wa_receipt: string }>(
        `/api/partners/${partner.partner_id}/settle`,
        {
          method: "POST",
          body: JSON.stringify({
            items: payloadItems,
            opex_lapak: opexNum,
            status_bayar: statusBayar,
            total_dibayar:
              dibayar !== ""
                ? Number(dibayar)
                : statusBayar === "LUNAS"
                  ? previewTagihanAkhir
                  : 0,
          }),
        }
      );

      setWaReceipt(res.wa_receipt);
      triggerRefresh();
      showToast("Setoran mitra berhasil dicatat!");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal menghitung setoran.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function copyReceipt() {
    if (!waReceipt) return;
    try {
      await navigator.clipboard.writeText(waReceipt);
      setCopied(true);
      showToast("Struk setoran disalin — siap tempel ke WhatsApp.");
    } catch {
      showToast("Salin manual dari kotak struk di bawah.", "info");
    }
  }

  return (
    <ModalFrame
      title={`Hitung Setoran: ${partner.nama_mitra}`}
      subtitle={`Skema: ${partner.skema.replace("_", " ")}`}
      onClose={onClose}
    >
      {waReceipt ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-950">
            Setoran selesai dicatat. Salin ringkasan di bawah untuk dikirim via
            WhatsApp:
          </div>
          <pre className="whitespace-pre-wrap rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs font-medium text-slate-900">
            {waReceipt}
          </pre>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={copyReceipt}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-extrabold text-white"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Tersalin!" : "Salin Struk WhatsApp"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-12 rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-800"
            >
              Selesai
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {partner.active_by_product.map((item) => {
            const row = inputs[item.product_id] ?? { sisa: "0", basi: "0" };
            const sisa = Number(row.sisa) || 0;
            const basi = Number(row.basi) || 0;
            const laku = item.qty_sisa - sisa - basi;
            return (
              <div
                key={item.product_id}
                className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-slate-950">
                    {item.nama_item}
                  </span>
                  <span className="text-xs font-bold text-slate-700">
                    Stok Aktif: {item.qty_sisa} pcs
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-600">
                      Sisa Segar
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={item.qty_sisa}
                      inputMode="numeric"
                      value={row.sisa}
                      onChange={(e) =>
                        setInputs((prev) => ({
                          ...prev,
                          [item.product_id]: { ...row, sisa: e.target.value },
                        }))
                      }
                      className="h-11 w-full rounded-xl border border-slate-300 bg-white px-2 text-center text-sm font-bold"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-rose-700">
                      Basi / Rusak
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={item.qty_sisa}
                      inputMode="numeric"
                      value={row.basi}
                      onChange={(e) =>
                        setInputs((prev) => ({
                          ...prev,
                          [item.product_id]: { ...row, basi: e.target.value },
                        }))
                      }
                      className="h-11 w-full rounded-xl border border-rose-300 bg-white px-2 text-center text-sm font-bold text-rose-900"
                    />
                  </div>
                  <div className="flex flex-col justify-center rounded-xl bg-emerald-100 px-2 text-center">
                    <span className="text-[10px] font-bold text-emerald-800">
                      Laku
                    </span>
                    <span
                      className={`text-base font-extrabold ${
                        laku < 0 ? "text-rose-700" : "text-emerald-950"
                      }`}
                    >
                      {laku}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}

          {partner.skema === "BAGI_HASIL" && (
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                OPEX Lapak Mitra Hari Ini (Rp)
              </label>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={opexLapak}
                onChange={(e) => setOpexLapak(e.target.value)}
                className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-sm font-bold"
              />
            </div>
          )}

          <div className="rounded-2xl border-2 border-slate-900 bg-slate-900 p-4 text-white">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>Total Laku</span>
              <span>{totalLaku} pcs</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-sm font-bold">Estimasi Tagihan Wajib</span>
              <span className="text-xl font-extrabold text-emerald-400">
                {formatRupiah(previewTagihanAkhir)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(["LUNAS", "TEMPO"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusBayar(st)}
                className={`h-11 rounded-xl border text-xs font-extrabold ${
                  statusBayar === st
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-300 bg-white text-slate-800"
                }`}
              >
                {st === "LUNAS" ? "Lunas Hari Ini" : "Bayar Tempo"}
              </button>
            ))}
          </div>

          {statusBayar === "TEMPO" && (
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                Nominal Dibayar Sekarang (Rp, boleh 0)
              </label>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                placeholder="0"
                value={dibayar}
                onChange={(e) => setDibayar(e.target.value)}
                className="h-12 w-full rounded-xl border-2 border-slate-300 px-3 text-sm font-bold"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="h-13 w-full rounded-xl bg-emerald-600 text-base font-extrabold text-white disabled:opacity-50"
          >
            {submitting ? "Menghitung..." : "Simpan Setoran & Buat Struk WA"}
          </button>
        </form>
      )}
    </ModalFrame>
  );
}
