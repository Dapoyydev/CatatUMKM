"use client";

import { useEffect, useState } from "react";
import {
  Banknote,
  Minus,
  PlusCircle,
  QrCode,
  RotateCcw,
  Settings2,
  ShoppingBag,
} from "lucide-react";
import { ProductionModal, ProductModal } from "@/components/Modals";
import {
  MorphButton,
  RollingNumber,
  staggerStyle,
  type MorphState,
} from "@/components/Motion";
import { apiJson } from "@/lib/client-api";
import { formatHpp, formatRupiah } from "@/lib/format";
import { useAppStore } from "@/store/useAppStore";
import type { PaymentMethod, ProductWithStock } from "@/types";

function estimateFifoHpp(product: ProductWithStock, qty: number): number {
  let remaining = qty;
  let totalHpp = 0;
  for (const b of product.active_batches) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, b.qty_sisa_pusat);
    totalHpp += take * b.hpp_per_unit;
    remaining -= take;
  }
  return totalHpp;
}

export function TabKasir() {
  const { refreshKey, triggerRefresh, showToast } = useAppStore();
  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [cart, setCart] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);
  const [payMorph, setPayMorph] = useState<Record<PaymentMethod, MorphState>>({
    TUNAI: "idle",
    QRIS: "idle",
  });
  const [openProductModal, setOpenProductModal] = useState(false);
  const [openProdModal, setOpenProdModal] = useState(false);

  const [undoBanner, setUndoBanner] = useState<{
    trx_id: number;
    omzet: number;
    secondsLeft: number;
  } | null>(null);
  const [undoExiting, setUndoExiting] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const data = await apiJson<ProductWithStock[]>("/api/products");
        if (active) setProducts(data);
      } catch (err) {
        if (active) {
          showToast(
            err instanceof Error ? err.message : "Gagal memuat produk.",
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
  }, [refreshKey, showToast]);

  // Hitung mundur banner Undo 5 detik dengan exit animation 150ms
  useEffect(() => {
    if (!undoBanner) return;
    if (undoBanner.secondsLeft <= 0) {
      setUndoExiting(true);
      const exitTimer = setTimeout(() => {
        setUndoBanner(null);
        setUndoExiting(false);
      }, 150);
      return () => clearTimeout(exitTimer);
    }
    const timer = setTimeout(() => {
      setUndoBanner((prev) =>
        prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null
      );
    }, 1000);
    return () => clearTimeout(timer);
  }, [undoBanner]);

  function addQty(product: ProductWithStock, delta: number) {
    setCart((prev) => {
      const current = prev[product.product_id] ?? 0;
      const next = Math.max(
        0,
        Math.min(product.stok_pusat_aktif, current + delta)
      );
      if (next === 0) {
        const copy = { ...prev };
        delete copy[product.product_id];
        return copy;
      }
      return { ...prev, [product.product_id]: next };
    });
  }

  function addNominal(product: ProductWithStock, rupiahNominal: number) {
    if (product.harga_jual_default <= 0) return;
    const units = Math.floor(rupiahNominal / product.harga_jual_default);
    if (units > 0) addQty(product, units);
  }

  const cartItems = products
    .map((p) => ({
      product: p,
      qty: cart[p.product_id] ?? 0,
    }))
    .filter((i) => i.qty > 0);

  const totalOmzet = cartItems.reduce(
    (s, i) => s + i.qty * i.product.harga_jual_default,
    0
  );
  const estTotalHpp = Math.round(
    cartItems.reduce((s, i) => s + estimateFifoHpp(i.product, i.qty), 0)
  );
  const estProfit = totalOmzet - estTotalHpp;
  const isSubmitting = payMorph.TUNAI !== "idle" || payMorph.QRIS !== "idle";

  async function checkout(metode: PaymentMethod) {
    if (cartItems.length === 0 || isSubmitting) return;
    setPayMorph((prev) => ({ ...prev, [metode]: "loading" }));
    try {
      const res = await apiJson<{
        trx_id: number;
        total_omzet: number;
      }>("/api/sales", {
        method: "POST",
        body: JSON.stringify({
          metode_bayar: metode,
          items: cartItems.map((i) => ({
            product_id: i.product.product_id,
            quantity: i.qty,
          })),
        }),
      });
      setPayMorph((prev) => ({ ...prev, [metode]: "success" }));
      setTimeout(() => {
        setPayMorph((prev) => ({ ...prev, [metode]: "idle" }));
      }, 650);
      setCart({});
      setUndoExiting(false);
      setUndoBanner({
        trx_id: res.trx_id,
        omzet: res.total_omzet,
        secondsLeft: 5,
      });
      triggerRefresh();
    } catch (err) {
      setPayMorph((prev) => ({ ...prev, [metode]: "idle" }));
      showToast(
        err instanceof Error ? err.message : "Transaksi kasir gagal.",
        "error"
      );
    }
  }

  async function handleUndo() {
    if (!undoBanner) return;
    const trxId = undoBanner.trx_id;
    setUndoExiting(true);
    setTimeout(() => {
      setUndoBanner(null);
      setUndoExiting(false);
    }, 150);
    try {
      await apiJson(`/api/sales/${trxId}/undo`, { method: "POST" });
      triggerRefresh();
      showToast("Transaksi dibatalkan — stok FIFO & kas dikembalikan.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Gagal membatalkan transaksi.",
        "error"
      );
    }
  }

  return (
    <div className="space-y-4">
      {/* Header & tombol kelola produk */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-950">
            Kasir Cepat Lapak Pusat
          </h2>
          <p className="text-xs font-medium text-slate-600">
            Potong otomatis batch FIFO terlama
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpenProductModal(true)}
          className="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-extrabold text-slate-900 transition-transform active:scale-95"
        >
          <Settings2 className="h-4 w-4" />
          Produk
        </button>
      </div>

      {/* Info jika semua stok pusat masih 0 */}
      {!loading &&
        products.length > 0 &&
        products.every((p) => p.stok_pusat_aktif === 0) && (
          <div className="catat-stagger-in flex items-center justify-between gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-3.5">
            <p className="text-xs font-bold text-amber-950">
              Stok pusat masih 0 pcs — buat Produksi Pagi dulu agar tombol
              kasir aktif.
            </p>
            <button
              type="button"
              onClick={() => setOpenProdModal(true)}
              className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-extrabold text-white transition-transform active:scale-95 active:bg-emerald-700"
            >
              <PlusCircle className="h-4 w-4" />+ Produksi Pagi
            </button>
          </div>
        )}

      {/* Banner Undo 5 Detik */}
      {undoBanner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border-2 border-amber-500 bg-amber-100 p-3 shadow ${
            undoExiting ? "catat-toast-out" : "catat-toast-in"
          }`}
        >
          <div>
            <p className="text-xs font-extrabold text-amber-950">
              Penjualan {formatRupiah(undoBanner.omzet)} tercatat!
            </p>
            <p className="text-[11px] font-semibold text-amber-900">
              Bisa dibatalkan dalam {undoBanner.secondsLeft} detik...
            </p>
          </div>
          <button
            type="button"
            onClick={handleUndo}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-slate-950 px-4 text-xs font-extrabold text-white transition-transform active:scale-95"
          >
            <RotateCcw className="h-4 w-4" />
            UNDO ({undoBanner.secondsLeft})
          </button>
        </div>
      )}

      {/* Daftar Produk Cepat (Stagger 40ms) */}
      {loading && products.length === 0 ? (
        <p className="py-6 text-center text-sm font-medium text-slate-500">
          Memuat daftar item...
        </p>
      ) : (
        <div className="space-y-3">
          {products.map((p, idx) => {
            const qty = cart[p.product_id] ?? 0;
            const outOfStock = p.stok_pusat_aktif <= 0;
            const oldestBatch = p.active_batches[0];

            return (
              <div
                key={p.product_id}
                style={staggerStyle(idx)}
                className={`catat-stagger-in rounded-2xl border-2 bg-white p-4 shadow-sm transition-colors duration-200 ${
                  qty > 0 ? "border-emerald-600" : "border-slate-200"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-950">
                      {p.nama_item}
                    </h3>
                    <p className="text-sm font-bold text-emerald-700">
                      {formatRupiah(p.harga_jual_default)} / pcs
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-600">
                      Stok Pusat:{" "}
                      <strong
                        className={
                          outOfStock ? "text-rose-700" : "text-slate-900"
                        }
                      >
                        {p.stok_pusat_aktif} pcs
                      </strong>
                      {oldestBatch && (
                        <span>
                          {" "}
                          • FIFO: {oldestBatch.kode_batch} (HPP{" "}
                          {formatHpp(oldestBatch.hpp_per_unit)})
                        </span>
                      )}
                    </p>
                  </div>

                  <div
                    key={qty}
                    className="catat-pop flex h-12 min-w-14 items-center justify-center rounded-xl bg-slate-900 px-3 text-lg font-black tabular-nums text-white"
                  >
                    {qty}
                  </div>
                </div>

                {/* Tombol cepat outdoor-friendly */}
                <div className="mt-3 grid grid-cols-5 gap-2">
                  <button
                    type="button"
                    disabled={qty <= 0}
                    onClick={() => addQty(p, -1)}
                    aria-label={`Kurangi ${p.nama_item}`}
                    className="flex min-h-12 items-center justify-center rounded-xl border-2 border-slate-300 bg-slate-100 font-extrabold text-slate-900 transition-transform active:scale-95 active:bg-slate-200 disabled:opacity-40"
                  >
                    <Minus className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    disabled={qty >= p.stok_pusat_aktif}
                    onClick={() => addQty(p, 1)}
                    className="min-h-12 rounded-xl border-2 border-slate-900 bg-slate-900 text-sm font-extrabold text-white transition-transform active:scale-95 active:bg-slate-800 disabled:opacity-35"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    disabled={qty >= p.stok_pusat_aktif}
                    onClick={() => addQty(p, 5)}
                    className="min-h-12 rounded-xl border-2 border-emerald-700 bg-emerald-600 text-sm font-extrabold text-white transition-transform active:scale-95 active:bg-emerald-700 disabled:opacity-35"
                  >
                    +5
                  </button>
                  <button
                    type="button"
                    disabled={qty >= p.stok_pusat_aktif}
                    onClick={() => addNominal(p, 5000)}
                    className="min-h-12 rounded-xl border-2 border-sky-700 bg-sky-600 text-xs font-extrabold text-white transition-transform active:scale-95 active:bg-sky-700 disabled:opacity-35"
                  >
                    +5rb
                  </button>
                  <button
                    type="button"
                    disabled={qty >= p.stok_pusat_aktif}
                    onClick={() => addNominal(p, 10000)}
                    className="min-h-12 rounded-xl border-2 border-indigo-700 bg-indigo-600 text-xs font-extrabold text-white transition-transform active:scale-95 active:bg-indigo-700 disabled:opacity-35"
                  >
                    +10rb
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Panel Checkout Sticky di Bawah Daftar */}
      <div className="rounded-2xl border-2 border-slate-900 bg-slate-900 p-4 text-white shadow-lg">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase text-slate-300">
              Total Omzet
            </p>
            <p className="text-2xl font-black text-white">
              <RollingNumber value={totalOmzet} format={formatRupiah} />
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold uppercase text-emerald-300">
              Estimasi Profit
            </p>
            <p className="text-lg font-extrabold text-emerald-400">
              <RollingNumber value={estProfit} format={formatRupiah} />
            </p>
          </div>
        </div>

        {/* Layout animation untuk rincian keranjang */}
        <div className="catat-collapse" data-open={cartItems.length > 0}>
          <div>
            <div className="mt-2 flex items-center justify-between border-t border-slate-700 pt-2 text-xs text-slate-300">
              <span className="flex items-center gap-1">
                <ShoppingBag className="h-3.5 w-3.5" />
                {cartItems.reduce((s, i) => s + i.qty, 0)} pcs (HPP FIFO:{" "}
                {formatRupiah(estTotalHpp)})
              </span>
              <button
                type="button"
                onClick={() => setCart({})}
                className="font-bold text-rose-400 underline"
              >
                Reset
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <MorphButton
            state={payMorph.TUNAI}
            idleLabel="BAYAR TUNAI"
            successLabel="Tunai Masuk!"
            disabled={cartItems.length === 0 || payMorph.QRIS !== "idle"}
            onClick={() => checkout("TUNAI")}
            icon={<Banknote className="h-5 w-5" />}
            className="bg-emerald-500 text-sm font-black text-slate-950 active:bg-emerald-400"
          />
          <MorphButton
            state={payMorph.QRIS}
            idleLabel="BAYAR QRIS"
            successLabel="QRIS Masuk!"
            disabled={cartItems.length === 0 || payMorph.TUNAI !== "idle"}
            onClick={() => checkout("QRIS")}
            icon={<QrCode className="h-5 w-5" />}
            className="bg-sky-400 text-sm font-black text-slate-950 active:bg-sky-300"
          />
        </div>
      </div>

      <ProductModal
        open={openProductModal}
        onClose={() => setOpenProductModal(false)}
        products={products}
      />
      <ProductionModal
        open={openProdModal}
        onClose={() => setOpenProdModal(false)}
        products={products}
      />
    </div>
  );
}
