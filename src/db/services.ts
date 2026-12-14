import { getDb, withTransaction } from "@/db";
import {
  formatDateID,
  formatRupiah,
  getFreshness,
  getLocalDateRange,
} from "@/lib/format";
import type {
  BatchDetail,
  CashLedgerEntry,
  ConsolidatedReport,
  DashboardSummary,
  FreshnessRadarItem,
  LocationStockView,
  PartnerActiveProductSummary,
  PartnerDetail,
  PartnerPricing,
  PartnerSchema,
  PartnerSettlement,
  PaymentMethod,
  Product,
  ProductWithStock,
  ProductionBatchInput,
  ReportRange,
  SalesTransaction,
  SettlementPayStatus,
  WasteLog,
} from "@/types";

export class AppError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function addHoursIso(baseIso: string, hours: number): string {
  const ms = new Date(baseIso).getTime();
  if (Number.isNaN(ms)) {
    throw new AppError("Format waktu produksi tidak valid.");
  }
  return new Date(ms + hours * 3_600_000).toISOString();
}

function makeBatchPrefix(namaItem: string): string {
  const clean = namaItem
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 3);
  return clean.padEnd(3, "X");
}

function generateBatchCode(
  db: ReturnType<typeof getDb>,
  namaItem: string,
  waktuIso: string
): string {
  const dt = new Date(waktuIso);
  const yy = String(dt.getFullYear()).slice(-2);
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  const datePart = `${yy}${mm}${dd}`;
  const prefix = makeBatchPrefix(namaItem);
  const pattern = `${prefix}-${datePart}-%`;
  const row = db
    .prepare(`SELECT COUNT(*) AS cnt FROM production_batches WHERE kode_batch LIKE ?`)
    .get(pattern) as { cnt: number };
  const seq = String(row.cnt + 1).padStart(2, "0");
  return `${prefix}-${datePart}-${seq}`;
}

function toSafePositiveInt(value: unknown, fieldName: string): number {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(`${fieldName} harus bilangan bulat positif.`);
  }
  return num;
}

function toSafeNonNegInt(value: unknown, fieldName: string): number {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) {
    throw new AppError(`${fieldName} tidak boleh negatif dan harus bilangan bulat.`);
  }
  return num;
}

function csvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  if (raw.includes(",") || raw.includes('"') || raw.includes("\n")) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

// ============================================================================
// PRODUK
// ============================================================================

export function listProducts(includeInactive = false): ProductWithStock[] {
  const db = getDb();
  const whereClause = includeInactive ? "" : "WHERE is_active = 1";
  const products = db
    .prepare(
      `SELECT product_id, nama_item, harga_jual_default, batas_simpan_jam, is_active
       FROM products ${whereClause}
       ORDER BY is_active DESC, product_id ASC`
    )
    .all() as unknown as Product[];

  const activeBatches = db
    .prepare(
      `SELECT batch_id, kode_batch, product_id, qty_sisa_pusat, hpp_per_unit, waktu_produksi, waktu_kadaluarsa
       FROM production_batches
       WHERE status = 'ACTIVE' AND qty_sisa_pusat > 0
       ORDER BY waktu_produksi ASC, batch_id ASC`
    )
    .all() as Array<{
    batch_id: number;
    kode_batch: string;
    product_id: number;
    qty_sisa_pusat: number;
    hpp_per_unit: number;
    waktu_produksi: string;
    waktu_kadaluarsa: string;
  }>;

  const byProduct = new Map<number, typeof activeBatches>();
  for (const b of activeBatches) {
    const list = byProduct.get(b.product_id) ?? [];
    list.push(b);
    byProduct.set(b.product_id, list);
  }

  return products.map((p) => {
    const batches = byProduct.get(p.product_id) ?? [];
    const total = batches.reduce((acc, b) => acc + b.qty_sisa_pusat, 0);
    return {
      ...p,
      stok_pusat_aktif: total,
      active_batches: batches.map((b) => ({
        batch_id: b.batch_id,
        kode_batch: b.kode_batch,
        qty_sisa_pusat: b.qty_sisa_pusat,
        hpp_per_unit: b.hpp_per_unit,
        waktu_produksi: b.waktu_produksi,
        waktu_kadaluarsa: b.waktu_kadaluarsa,
      })),
    };
  });
}

export function createProduct(input: {
  nama_item: string;
  harga_jual_default: number;
  batas_simpan_jam?: number;
}): Product {
  const nama = String(input.nama_item ?? "").trim();
  if (!nama) {
    throw new AppError("Nama produk wajib diisi.");
  }
  const harga = toSafePositiveInt(input.harga_jual_default, "Harga jual default");
  const batasJam = toSafePositiveInt(
    input.batas_simpan_jam ?? 72,
    "Batas simpan (jam)"
  );

  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO products (nama_item, harga_jual_default, batas_simpan_jam, is_active)
       VALUES (?, ?, ?, 1)`
    )
    .run(nama, harga, batasJam);

  return db
    .prepare(
      `SELECT product_id, nama_item, harga_jual_default, batas_simpan_jam, is_active
       FROM products WHERE product_id = ?`
    )
    .get(Number(res.lastInsertRowid)) as unknown as Product;
}

export function updateProduct(
  productId: number,
  input: {
    nama_item?: string;
    harga_jual_default?: number;
    batas_simpan_jam?: number;
    is_active?: 0 | 1;
  }
): Product {
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT product_id, nama_item, harga_jual_default, batas_simpan_jam, is_active
       FROM products WHERE product_id = ?`
    )
    .get(productId) as unknown as Product | undefined;
  if (!existing) {
    throw new AppError("Produk tidak ditemukan.", 404);
  }

  const nama =
    input.nama_item !== undefined
      ? String(input.nama_item).trim()
      : existing.nama_item;
  if (!nama) {
    throw new AppError("Nama produk wajib diisi.");
  }
  const harga =
    input.harga_jual_default !== undefined
      ? toSafePositiveInt(input.harga_jual_default, "Harga jual default")
      : existing.harga_jual_default;
  const batasJam =
    input.batas_simpan_jam !== undefined
      ? toSafePositiveInt(input.batas_simpan_jam, "Batas simpan (jam)")
      : existing.batas_simpan_jam;
  const isActive =
    input.is_active !== undefined ? (input.is_active ? 1 : 0) : existing.is_active;

  db.prepare(
    `UPDATE products
     SET nama_item = ?, harga_jual_default = ?, batas_simpan_jam = ?, is_active = ?
     WHERE product_id = ?`
  ).run(nama, harga, batasJam, isActive, productId);

  return db
    .prepare(
      `SELECT product_id, nama_item, harga_jual_default, batas_simpan_jam, is_active
       FROM products WHERE product_id = ?`
    )
    .get(productId) as unknown as Product;
}

// ============================================================================
// BATCH PRODUKSI PAGI & WASTE & OPEX
// ============================================================================

export function createProductionBatch(input: ProductionBatchInput) {
  const db = getDb();
  const waktuProduksi = input.waktu_produksi
    ? new Date(input.waktu_produksi).toISOString()
    : new Date().toISOString();

  if (Number.isNaN(new Date(waktuProduksi).getTime())) {
    throw new AppError("Waktu produksi tidak valid.");
  }

  return withTransaction(db, () => {
    const createdBatches: Array<{
      batch_id: number;
      kode_batch: string;
      product_id: number;
      nama_item: string;
      qty_awal: number;
      total_modal_bahan: number;
      hpp_per_unit: number;
      waktu_produksi: string;
      waktu_kadaluarsa: string;
    }> = [];

    if (input.mode === "SINGLE") {
      const productId = toSafePositiveInt(input.product_id, "Produk");
      const qtyAwal = toSafePositiveInt(input.qty_awal, "Qty produksi layak jual");
      const totalModal = toSafePositiveInt(
        input.total_modal_bahan,
        "Total modal bahan"
      );

      const product = db
        .prepare(
          `SELECT product_id, nama_item, harga_jual_default, batas_simpan_jam
           FROM products WHERE product_id = ?`
        )
        .get(productId) as
        | {
            product_id: number;
            nama_item: string;
            harga_jual_default: number;
            batas_simpan_jam: number;
          }
        | undefined;
      if (!product) {
        throw new AppError("Produk tidak ditemukan.", 404);
      }

      const hppPerUnit = totalModal / qtyAwal;
      const waktuKadaluarsa = addHoursIso(
        waktuProduksi,
        product.batas_simpan_jam || 72
      );
      const kodeBatch =
        input.kode_batch?.trim() ||
        generateBatchCode(db, product.nama_item, waktuProduksi);

      const res = db
        .prepare(
          `INSERT INTO production_batches
           (kode_batch, product_id, waktu_produksi, waktu_kadaluarsa, qty_awal, qty_sisa_pusat, total_modal_bahan, hpp_per_unit, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
        )
        .run(
          kodeBatch,
          productId,
          waktuProduksi,
          waktuKadaluarsa,
          qtyAwal,
          qtyAwal,
          totalModal,
          hppPerUnit
        );

      const batchId = Number(res.lastInsertRowid);
      db.prepare(
        `INSERT INTO cash_ledger (waktu_catat, tipe, kategori, nominal, referensi_id, catatan)
         VALUES (?, 'OUT', 'BELANJA_BAHAN', ?, ?, ?)`
      ).run(
        waktuProduksi,
        totalModal,
        batchId,
        `Belanja bahan ${kodeBatch} (${product.nama_item} x${qtyAwal})`
      );

      createdBatches.push({
        batch_id: batchId,
        kode_batch: kodeBatch,
        product_id: productId,
        nama_item: product.nama_item,
        qty_awal: qtyAwal,
        total_modal_bahan: totalModal,
        hpp_per_unit: hppPerUnit,
        waktu_produksi: waktuProduksi,
        waktu_kadaluarsa: waktuKadaluarsa,
      });

      return { mode: "SINGLE" as const, total_belanja: totalModal, batches: createdBatches };
    }

    // Mode MIXED: 1 Adonan Induk untuk beberapa produk (Alokasi Nilai Jual, Section 3.3.B)
    const totalModalAdonan = toSafePositiveInt(
      input.total_modal_adonan,
      "Total modal adonan induk"
    );
    if (!Array.isArray(input.items) || input.items.length < 2) {
      throw new AppError(
        "Mode adonan campuran memerlukan minimal 2 jenis produk turunan."
      );
    }

    const enrichedItems = input.items.map((item) => {
      const productId = toSafePositiveInt(item.product_id, "Produk");
      const qtyAwal = toSafePositiveInt(item.qty_awal, "Qty produk turunan");
      const tambahan = toSafeNonNegInt(
        item.bahan_tambahan_khusus ?? 0,
        "Bahan tambahan khusus"
      );
      const product = db
        .prepare(
          `SELECT product_id, nama_item, harga_jual_default, batas_simpan_jam
           FROM products WHERE product_id = ?`
        )
        .get(productId) as
        | {
            product_id: number;
            nama_item: string;
            harga_jual_default: number;
            batas_simpan_jam: number;
          }
        | undefined;
      if (!product) {
        throw new AppError(`Produk ID ${productId} tidak ditemukan.`, 404);
      }
      const nilaiJual = qtyAwal * product.harga_jual_default;
      return {
        product,
        qty_awal: qtyAwal,
        tambahan,
        nilai_jual: nilaiJual,
      };
    });

    const totalNilaiJualBatch = enrichedItems.reduce(
      (sum, item) => sum + item.nilai_jual,
      0
    );
    if (totalNilaiJualBatch <= 0) {
      throw new AppError("Total nilai jual batch tidak valid.");
    }

    let totalTambahan = 0;
    for (const item of enrichedItems) {
      const modalAlokasi =
        totalModalAdonan * (item.nilai_jual / totalNilaiJualBatch);
      const totalModalProduk = modalAlokasi + item.tambahan;
      const hppPerUnit = totalModalProduk / item.qty_awal;
      totalTambahan += item.tambahan;

      const waktuKadaluarsa = addHoursIso(
        waktuProduksi,
        item.product.batas_simpan_jam || 72
      );
      const kodeBatch = generateBatchCode(
        db,
        item.product.nama_item,
        waktuProduksi
      );

      const res = db
        .prepare(
          `INSERT INTO production_batches
           (kode_batch, product_id, waktu_produksi, waktu_kadaluarsa, qty_awal, qty_sisa_pusat, total_modal_bahan, hpp_per_unit, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
        )
        .run(
          kodeBatch,
          item.product.product_id,
          waktuProduksi,
          waktuKadaluarsa,
          item.qty_awal,
          item.qty_awal,
          Math.round(totalModalProduk),
          hppPerUnit
        );

      const batchId = Number(res.lastInsertRowid);
      createdBatches.push({
        batch_id: batchId,
        kode_batch: kodeBatch,
        product_id: item.product.product_id,
        nama_item: item.product.nama_item,
        qty_awal: item.qty_awal,
        total_modal_bahan: Math.round(totalModalProduk),
        hpp_per_unit: hppPerUnit,
        waktu_produksi: waktuProduksi,
        waktu_kadaluarsa: waktuKadaluarsa,
      });
    }

    const totalBelanjaKas = totalModalAdonan + totalTambahan;
    db.prepare(
      `INSERT INTO cash_ledger (waktu_catat, tipe, kategori, nominal, referensi_id, catatan)
       VALUES (?, 'OUT', 'BELANJA_BAHAN', ?, ?, ?)`
    ).run(
      waktuProduksi,
      totalBelanjaKas,
      createdBatches[0]?.batch_id ?? null,
      `Belanja adonan campuran (${createdBatches
        .map((b) => `${b.kode_batch}:${b.qty_awal}`)
        .join(", ")})`
    );

    return {
      mode: "MIXED" as const,
      total_belanja: totalBelanjaKas,
      batches: createdBatches,
    };
  });
}

export function listBatches(statusFilter?: "ACTIVE" | "ALL"): {
  batches: BatchDetail[];
  waste_history: WasteLog[];
} {
  const db = getDb();
  const whereClause =
    statusFilter === "ACTIVE" ? "WHERE pb.status = 'ACTIVE'" : "";

  const rows = db
    .prepare(
      `SELECT pb.*, p.nama_item, p.harga_jual_default
       FROM production_batches pb
       JOIN products p ON p.product_id = pb.product_id
       ${whereClause}
       ORDER BY pb.waktu_produksi DESC, pb.batch_id DESC
       LIMIT 100`
    )
    .all() as Array<{
    batch_id: number;
    kode_batch: string;
    product_id: number;
    waktu_produksi: string;
    waktu_kadaluarsa: string;
    qty_awal: number;
    qty_sisa_pusat: number;
    total_modal_bahan: number;
    hpp_per_unit: number;
    status: "ACTIVE" | "DEPLETED" | "EXPIRED";
    nama_item: string;
    harga_jual_default: number;
  }>;

  const distRows = db
    .prepare(
      `SELECT ls.*, pa.nama_mitra, pa.skema, pb.kode_batch, pb.product_id, pb.waktu_produksi, p.nama_item
       FROM location_stocks ls
       JOIN partners pa ON pa.partner_id = ls.partner_id
       JOIN production_batches pb ON pb.batch_id = ls.batch_id
       JOIN products p ON p.product_id = pb.product_id
       ORDER BY ls.waktu_kirim DESC, ls.loc_stock_id DESC`
    )
    .all() as Array<{
    loc_stock_id: number;
    partner_id: number;
    batch_id: number;
    waktu_kirim: string;
    waktu_kadaluarsa: string;
    qty_kirim: number;
    qty_sisa: number;
    hpp_per_unit: number;
    status: "ACTIVE" | "SETTLED" | "EXPIRED";
    nama_mitra: string;
    skema: PartnerSchema;
    kode_batch: string;
    product_id: number;
    waktu_produksi: string;
    nama_item: string;
  }>;

  const wasteRows = db
    .prepare(
      `SELECT wl.*, pb.kode_batch, p.nama_item
       FROM waste_logs wl
       JOIN production_batches pb ON pb.batch_id = wl.batch_id
       JOIN products p ON p.product_id = pb.product_id
       ORDER BY wl.waktu_buang DESC, wl.waste_id DESC
       LIMIT 100`
    )
    .all() as unknown as WasteLog[];

  const distByBatch = new Map<number, LocationStockView[]>();
  for (const d of distRows) {
    const list = distByBatch.get(d.batch_id) ?? [];
    list.push({
      ...d,
      freshness: getFreshness(d.waktu_produksi, d.waktu_kadaluarsa),
    });
    distByBatch.set(d.batch_id, list);
  }

  const wasteByBatch = new Map<number, WasteLog[]>();
  for (const w of wasteRows) {
    const list = wasteByBatch.get(w.batch_id) ?? [];
    list.push(w);
    wasteByBatch.set(w.batch_id, list);
  }

  const batches: BatchDetail[] = rows.map((row) => ({
    ...row,
    freshness: getFreshness(row.waktu_produksi, row.waktu_kadaluarsa),
    distributions: distByBatch.get(row.batch_id) ?? [],
    wastes: wasteByBatch.get(row.batch_id) ?? [],
  }));

  return { batches, waste_history: wasteRows };
}

export function discardBatchWaste(
  batchId: number,
  qtyBasi: number,
  catatan?: string
) {
  const qty = toSafePositiveInt(qtyBasi, "Jumlah basi");
  const db = getDb();

  return withTransaction(db, () => {
    const batch = db
      .prepare(
        `SELECT pb.*, p.nama_item
         FROM production_batches pb
         JOIN products p ON p.product_id = pb.product_id
         WHERE pb.batch_id = ?`
      )
      .get(batchId) as
      | {
          batch_id: number;
          kode_batch: string;
          qty_sisa_pusat: number;
          hpp_per_unit: number;
          status: string;
          nama_item: string;
        }
      | undefined;

    if (!batch) {
      throw new AppError("Batch produksi tidak ditemukan.", 404);
    }
    if (qty > batch.qty_sisa_pusat) {
      throw new AppError(
        `Qty basi (${qty}) melebihi sisa stok pusat (${batch.qty_sisa_pusat}).`
      );
    }

    const newRemaining = batch.qty_sisa_pusat - qty;
    const newStatus = newRemaining === 0 ? "EXPIRED" : batch.status;
    db.prepare(
      `UPDATE production_batches
       SET qty_sisa_pusat = ?, status = ?
       WHERE batch_id = ?`
    ).run(newRemaining, newStatus, batchId);

    const totalKerugian = qty * batch.hpp_per_unit;
    const nowIso = new Date().toISOString();
    const res = db
      .prepare(
        `INSERT INTO waste_logs (waktu_buang, batch_id, qty_basi, hpp_per_unit, total_kerugian, catatan)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        nowIso,
        batchId,
        qty,
        batch.hpp_per_unit,
        totalKerugian,
        catatan?.trim() || "Stok kadaluwarsa / rusak dibuang"
      );

    // Penting (FR-06): Kerugian waste tidak pernah memotong saldo kas tunai (cash_ledger).
    return {
      waste_id: Number(res.lastInsertRowid),
      batch_id: batchId,
      kode_batch: batch.kode_batch,
      nama_item: batch.nama_item,
      qty_basi: qty,
      qty_sisa_pusat_baru: newRemaining,
      total_kerugian: Math.round(totalKerugian),
    };
  });
}

export function recordOpex(nominal: number, catatan: string) {
  const safeNominal = toSafePositiveInt(nominal, "Nominal OPEX");
  const cleanNote = String(catatan ?? "").trim();
  if (!cleanNote) {
    throw new AppError("Keterangan pengeluaran operasional wajib diisi.");
  }

  const db = getDb();
  return withTransaction(db, () => {
    const nowIso = new Date().toISOString();
    const res = db
      .prepare(
        `INSERT INTO cash_ledger (waktu_catat, tipe, kategori, nominal, referensi_id, catatan)
         VALUES (?, 'OUT', 'OPEX_HARIAN', ?, NULL, ?)`
      )
      .run(nowIso, safeNominal, cleanNote);

    return {
      ledger_id: Number(res.lastInsertRowid),
      waktu_catat: nowIso,
      nominal: safeNominal,
      catatan: cleanNote,
    };
  });
}

export function listRecentOpex(limit = 30): CashLedgerEntry[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT * FROM cash_ledger
       WHERE kategori = 'OPEX_HARIAN'
       ORDER BY waktu_catat DESC, ledger_id DESC
       LIMIT ?`
    )
    .all(limit) as unknown as CashLedgerEntry[];
}

// ============================================================================
// KASIR PUSAT (FIFO OTOMATIS + UNDO 5 DETIK)
// ============================================================================

export function createSale(input: {
  items: Array<{ product_id: number; quantity: number }>;
  metode_bayar: PaymentMethod;
}) {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new AppError("Keranjang kasir masih kosong.");
  }
  const metode: PaymentMethod =
    input.metode_bayar === "QRIS" ? "QRIS" : "TUNAI";

  // Gabungkan item duplikat jika ada
  const qtyByProduct = new Map<number, number>();
  for (const row of input.items) {
    const pid = toSafePositiveInt(row.product_id, "Produk");
    const qty = toSafePositiveInt(row.quantity, "Qty item");
    qtyByProduct.set(pid, (qtyByProduct.get(pid) ?? 0) + qty);
  }

  const db = getDb();
  return withTransaction(db, () => {
    const nowIso = new Date().toISOString();
    let totalOmzet = 0;
    let totalHppExact = 0;

    const allocations: Array<{
      batch_id: number;
      kode_batch: string;
      qty_terpotong: number;
      hpp_tercatat: number;
      new_qty_sisa: number;
      new_status: string;
    }> = [];

    for (const [productId, reqQty] of qtyByProduct.entries()) {
      const product = db
        .prepare(
          `SELECT product_id, nama_item, harga_jual_default
           FROM products WHERE product_id = ? AND is_active = 1`
        )
        .get(productId) as
        | { product_id: number; nama_item: string; harga_jual_default: number }
        | undefined;
      if (!product) {
        throw new AppError(`Produk ID ${productId} tidak ditemukan atau nonaktif.`, 404);
      }

      const activeBatches = db
        .prepare(
          `SELECT batch_id, kode_batch, qty_sisa_pusat, hpp_per_unit
           FROM production_batches
           WHERE product_id = ? AND status = 'ACTIVE' AND qty_sisa_pusat > 0
           ORDER BY waktu_produksi ASC, batch_id ASC`
        )
        .all(productId) as Array<{
        batch_id: number;
        kode_batch: string;
        qty_sisa_pusat: number;
        hpp_per_unit: number;
      }>;

      const availableQty = activeBatches.reduce(
        (sum, b) => sum + b.qty_sisa_pusat,
        0
      );
      if (availableQty < reqQty) {
        throw new AppError(
          `Stok ${product.nama_item} di pusat tidak cukup (tersedia ${availableQty}, diminta ${reqQty}).`
        );
      }

      totalOmzet += reqQty * product.harga_jual_default;

      let remaining = reqQty;
      for (const batch of activeBatches) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, batch.qty_sisa_pusat);
        const hppTercatat = take * batch.hpp_per_unit;
        totalHppExact += hppTercatat;
        const newSisa = batch.qty_sisa_pusat - take;
        allocations.push({
          batch_id: batch.batch_id,
          kode_batch: batch.kode_batch,
          qty_terpotong: take,
          hpp_tercatat: hppTercatat,
          new_qty_sisa: newSisa,
          new_status: newSisa === 0 ? "DEPLETED" : "ACTIVE",
        });
        remaining -= take;
      }
    }

    const totalHppRounded = Math.round(totalHppExact);
    const trxRes = db
      .prepare(
        `INSERT INTO sales_transactions (waktu_transaksi, total_omzet, total_hpp, metode_bayar)
         VALUES (?, ?, ?, ?)`
      )
      .run(nowIso, totalOmzet, totalHppRounded, metode);
    const trxId = Number(trxRes.lastInsertRowid);

    const insertAlloc = db.prepare(
      `INSERT INTO sales_batch_allocations (trx_id, batch_id, qty_terpotong, hpp_tercatat)
       VALUES (?, ?, ?, ?)`
    );
    const updateBatch = db.prepare(
      `UPDATE production_batches
       SET qty_sisa_pusat = ?, status = ?
       WHERE batch_id = ?`
    );

    for (const alloc of allocations) {
      insertAlloc.run(trxId, alloc.batch_id, alloc.qty_terpotong, alloc.hpp_tercatat);
      updateBatch.run(alloc.new_qty_sisa, alloc.new_status, alloc.batch_id);
    }

    db.prepare(
      `INSERT INTO cash_ledger (waktu_catat, tipe, kategori, nominal, referensi_id, catatan)
       VALUES (?, 'IN', 'JUALAN_PUSAT', ?, ?, ?)`
    ).run(nowIso, totalOmzet, trxId, `Penjualan Kasir Pusat (${metode})`);

    return {
      trx_id: trxId,
      waktu_transaksi: nowIso,
      total_omzet: totalOmzet,
      total_hpp: totalHppRounded,
      estimasi_profit: totalOmzet - totalHppRounded,
      metode_bayar: metode,
      allocations: allocations.map((a) => ({
        batch_id: a.batch_id,
        kode_batch: a.kode_batch,
        qty_terpotong: a.qty_terpotong,
      })),
    };
  });
}

export function undoSale(trxId: number) {
  const db = getDb();
  return withTransaction(db, () => {
    const trx = db
      .prepare(
        `SELECT trx_id, waktu_transaksi, total_omzet, total_hpp, metode_bayar
         FROM sales_transactions WHERE trx_id = ?`
      )
      .get(trxId) as SalesTransaction | undefined;

    if (!trx) {
      throw new AppError("Transaksi tidak ditemukan atau sudah dibatalkan.", 404);
    }

    const ageMs = Date.now() - new Date(trx.waktu_transaksi).getTime();
    if (ageMs > 30_000) {
      throw new AppError("Batas waktu Undo cepat telah lewat (maksimal 30 detik).");
    }

    const allocations = db
      .prepare(
        `SELECT alloc_id, batch_id, qty_terpotong
         FROM sales_batch_allocations WHERE trx_id = ?`
      )
      .all(trxId) as Array<{
      alloc_id: number;
      batch_id: number;
      qty_terpotong: number;
    }>;

    const restoreBatch = db.prepare(
      `UPDATE production_batches
       SET qty_sisa_pusat = qty_sisa_pusat + ?,
           status = CASE WHEN status = 'DEPLETED' THEN 'ACTIVE' ELSE status END
       WHERE batch_id = ?`
    );

    for (const alloc of allocations) {
      restoreBatch.run(alloc.qty_terpotong, alloc.batch_id);
    }

    db.prepare(`DELETE FROM sales_batch_allocations WHERE trx_id = ?`).run(trxId);
    db.prepare(`DELETE FROM sales_transactions WHERE trx_id = ?`).run(trxId);
    db.prepare(
      `DELETE FROM cash_ledger WHERE kategori = 'JUALAN_PUSAT' AND referensi_id = ?`
    ).run(trxId);

    return {
      undone_trx_id: trxId,
      restored_omzet: trx.total_omzet,
    };
  });
}

// ============================================================================
// MITRA, DISTRIBUSI FIFO LINTAS LOKASI & SETORAN TUTUP LAPAK
// ============================================================================

function validatePartnerPayload(input: {
  nama_mitra: string;
  skema: PartnerSchema;
  persen_bagi_hasil?: number;
  persen_tanggung_waste?: number;
}) {
  const nama = String(input.nama_mitra ?? "").trim();
  if (!nama) {
    throw new AppError("Nama mitra wajib diisi.");
  }
  const validSchemas: PartnerSchema[] = [
    "BELI_PUTUS",
    "KONSINYASI",
    "BAGI_HASIL",
  ];
  if (!validSchemas.includes(input.skema)) {
    throw new AppError("Skema mitra tidak valid.");
  }
  const persenBagiHasil = Number(input.persen_bagi_hasil ?? 0);
  const persenTanggungWaste = Number(input.persen_tanggung_waste ?? 100);
  if (
    !Number.isFinite(persenBagiHasil) ||
    persenBagiHasil < 0 ||
    persenBagiHasil > 100
  ) {
    throw new AppError("Persentase bagi hasil harus antara 0 - 100.");
  }
  if (
    !Number.isFinite(persenTanggungWaste) ||
    persenTanggungWaste < 0 ||
    persenTanggungWaste > 100
  ) {
    throw new AppError("Persentase tanggung waste harus antara 0 - 100.");
  }
  return { nama, persenBagiHasil, persenTanggungWaste };
}

export function listPartners(includeInactive = false): PartnerDetail[] {
  const db = getDb();
  const whereClause = includeInactive ? "" : "WHERE is_active = 1";
  const partners = db
    .prepare(
      `SELECT * FROM partners ${whereClause} ORDER BY is_active DESC, partner_id ASC`
    )
    .all() as Array<{
    partner_id: number;
    nama_mitra: string;
    lokasi: string | null;
    skema: PartnerSchema;
    persen_bagi_hasil: number;
    persen_tanggung_waste: number;
    is_active: 0 | 1;
  }>;

  const products = db
    .prepare(
      `SELECT product_id, nama_item, harga_jual_default
       FROM products WHERE is_active = 1 ORDER BY product_id ASC`
    )
    .all() as Array<{
    product_id: number;
    nama_item: string;
    harga_jual_default: number;
  }>;

  const pricingRows = db
    .prepare(
      `SELECT pp.pricing_id, pp.partner_id, pp.product_id, pp.harga_mitra, p.nama_item, p.harga_jual_default
       FROM partner_pricing pp
       JOIN products p ON p.product_id = pp.product_id`
    )
    .all() as unknown as PartnerPricing[];

  const stockRows = db
    .prepare(
      `SELECT ls.*, pa.nama_mitra, pa.skema, pb.kode_batch, pb.product_id, pb.waktu_produksi, p.nama_item
       FROM location_stocks ls
       JOIN partners pa ON pa.partner_id = ls.partner_id
       JOIN production_batches pb ON pb.batch_id = ls.batch_id
       JOIN products p ON p.product_id = pb.product_id
       WHERE ls.status = 'ACTIVE' AND ls.qty_sisa > 0
       ORDER BY ls.waktu_kadaluarsa ASC, ls.loc_stock_id ASC`
    )
    .all() as Array<{
    loc_stock_id: number;
    partner_id: number;
    batch_id: number;
    waktu_kirim: string;
    waktu_kadaluarsa: string;
    qty_kirim: number;
    qty_sisa: number;
    hpp_per_unit: number;
    status: "ACTIVE" | "SETTLED" | "EXPIRED";
    nama_mitra: string;
    skema: PartnerSchema;
    kode_batch: string;
    product_id: number;
    waktu_produksi: string;
    nama_item: string;
  }>;

  const settlementRows = db
    .prepare(
      `SELECT * FROM partner_settlements
       ORDER BY tanggal_setoran DESC, settlement_id DESC`
    )
    .all() as unknown as PartnerSettlement[];

  return partners.map((partner) => {
    const customPricing = pricingRows.filter(
      (pr) => pr.partner_id === partner.partner_id
    );
    const priceByProduct = new Map<number, number>();
    for (const pr of customPricing) {
      priceByProduct.set(pr.product_id, pr.harga_mitra);
    }

    const fullPricing: PartnerPricing[] = products.map((prod) => ({
      pricing_id:
        customPricing.find((c) => c.product_id === prod.product_id)
          ?.pricing_id ?? 0,
      partner_id: partner.partner_id,
      product_id: prod.product_id,
      nama_item: prod.nama_item,
      harga_jual_default: prod.harga_jual_default,
      harga_mitra:
        priceByProduct.get(prod.product_id) ?? prod.harga_jual_default,
    }));

    const activeStocks: LocationStockView[] = stockRows
      .filter((s) => s.partner_id === partner.partner_id)
      .map((s) => ({
        ...s,
        freshness: getFreshness(s.waktu_produksi, s.waktu_kadaluarsa),
      }));

    // Kelompokkan stok aktif mitra per produk untuk UI Setoran
    const groupMap = new Map<number, PartnerActiveProductSummary>();
    const urgencyRank = { MERAH: 0, KUNING: 1, HIJAU: 2 };
    for (const s of activeStocks) {
      const existing = groupMap.get(s.product_id);
      const hargaMitra =
        priceByProduct.get(s.product_id) ??
        products.find((p) => p.product_id === s.product_id)
          ?.harga_jual_default ??
        0;
      if (!existing) {
        groupMap.set(s.product_id, {
          product_id: s.product_id,
          nama_item: s.nama_item,
          harga_jual_default:
            products.find((p) => p.product_id === s.product_id)
              ?.harga_jual_default ?? hargaMitra,
          harga_mitra: hargaMitra,
          qty_sisa: s.qty_sisa,
          nilai_aset_hpp: s.qty_sisa * s.hpp_per_unit,
          worst_freshness: s.freshness,
        });
      } else {
        existing.qty_sisa += s.qty_sisa;
        existing.nilai_aset_hpp += s.qty_sisa * s.hpp_per_unit;
        if (
          urgencyRank[s.freshness.level] <
          urgencyRank[existing.worst_freshness.level]
        ) {
          existing.worst_freshness = s.freshness;
        }
      }
    }

    const partnerSettlements = settlementRows.filter(
      (st) => st.partner_id === partner.partner_id
    );
    const totalTempo = partnerSettlements
      .filter((st) => st.status_bayar === "TEMPO")
      .reduce(
        (sum, st) => sum + Math.max(0, st.total_tagihan - st.total_dibayar),
        0
      );

    return {
      ...partner,
      pricing: fullPricing,
      active_stocks: activeStocks,
      active_by_product: Array.from(groupMap.values()),
      recent_settlements: partnerSettlements.slice(0, 10),
      total_tempo_terhutang: totalTempo,
    };
  });
}

export function createPartner(input: {
  nama_mitra: string;
  lokasi?: string;
  skema: PartnerSchema;
  persen_bagi_hasil?: number;
  persen_tanggung_waste?: number;
  pricing?: Array<{ product_id: number; harga_mitra: number }>;
}) {
  const { nama, persenBagiHasil, persenTanggungWaste } =
    validatePartnerPayload(input);
  const db = getDb();

  return withTransaction(db, () => {
    const res = db
      .prepare(
        `INSERT INTO partners (nama_mitra, lokasi, skema, persen_bagi_hasil, persen_tanggung_waste, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`
      )
      .run(
        nama,
        input.lokasi?.trim() || null,
        input.skema,
        persenBagiHasil,
        persenTanggungWaste
      );

    const partnerId = Number(res.lastInsertRowid);
    if (Array.isArray(input.pricing)) {
      const upsert = db.prepare(
        `INSERT INTO partner_pricing (partner_id, product_id, harga_mitra)
         VALUES (?, ?, ?)
         ON CONFLICT(partner_id, product_id) DO UPDATE SET harga_mitra = excluded.harga_mitra`
      );
      for (const pr of input.pricing) {
        const pid = toSafePositiveInt(pr.product_id, "Produk harga mitra");
        const harga = toSafePositiveInt(pr.harga_mitra, "Harga mitra");
        upsert.run(partnerId, pid, harga);
      }
    }

    return listPartners(true).find((p) => p.partner_id === partnerId)!;
  });
}

export function updatePartner(
  partnerId: number,
  input: {
    nama_mitra?: string;
    lokasi?: string;
    skema?: PartnerSchema;
    persen_bagi_hasil?: number;
    persen_tanggung_waste?: number;
    is_active?: 0 | 1;
    pricing?: Array<{ product_id: number; harga_mitra: number }>;
  }
) {
  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM partners WHERE partner_id = ?`)
    .get(partnerId) as
    | {
        partner_id: number;
        nama_mitra: string;
        lokasi: string | null;
        skema: PartnerSchema;
        persen_bagi_hasil: number;
        persen_tanggung_waste: number;
        is_active: 0 | 1;
      }
    | undefined;
  if (!existing) {
    throw new AppError("Mitra tidak ditemukan.", 404);
  }

  const merged = {
    nama_mitra: input.nama_mitra ?? existing.nama_mitra,
    skema: input.skema ?? existing.skema,
    persen_bagi_hasil: input.persen_bagi_hasil ?? existing.persen_bagi_hasil,
    persen_tanggung_waste:
      input.persen_tanggung_waste ?? existing.persen_tanggung_waste,
  };
  const { nama, persenBagiHasil, persenTanggungWaste } =
    validatePartnerPayload(merged);

  return withTransaction(db, () => {
    db.prepare(
      `UPDATE partners
       SET nama_mitra = ?, lokasi = ?, skema = ?, persen_bagi_hasil = ?, persen_tanggung_waste = ?, is_active = ?
       WHERE partner_id = ?`
    ).run(
      nama,
      input.lokasi !== undefined ? input.lokasi?.trim() || null : existing.lokasi,
      merged.skema,
      persenBagiHasil,
      persenTanggungWaste,
      input.is_active !== undefined
        ? input.is_active
          ? 1
          : 0
        : existing.is_active,
      partnerId
    );

    if (Array.isArray(input.pricing)) {
      const upsert = db.prepare(
        `INSERT INTO partner_pricing (partner_id, product_id, harga_mitra)
         VALUES (?, ?, ?)
         ON CONFLICT(partner_id, product_id) DO UPDATE SET harga_mitra = excluded.harga_mitra`
      );
      for (const pr of input.pricing) {
        const pid = toSafePositiveInt(pr.product_id, "Produk harga mitra");
        const harga = toSafePositiveInt(pr.harga_mitra, "Harga mitra");
        upsert.run(partnerId, pid, harga);
      }
    }

    return listPartners(true).find((p) => p.partner_id === partnerId)!;
  });
}

export function distributeStockToPartner(
  partnerId: number,
  input: {
    items: Array<{ product_id: number; quantity: number }>;
    status_bayar?: SettlementPayStatus;
    total_dibayar?: number;
  }
) {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new AppError("Pilih minimal 1 item stok yang dikirim ke mitra.");
  }

  const qtyByProduct = new Map<number, number>();
  for (const row of input.items) {
    const pid = toSafePositiveInt(row.product_id, "Produk");
    const qty = toSafePositiveInt(row.quantity, "Qty kirim");
    qtyByProduct.set(pid, (qtyByProduct.get(pid) ?? 0) + qty);
  }

  const db = getDb();
  return withTransaction(db, () => {
    const partner = db
      .prepare(`SELECT * FROM partners WHERE partner_id = ?`)
      .get(partnerId) as
      | {
          partner_id: number;
          nama_mitra: string;
          skema: PartnerSchema;
        }
      | undefined;
    if (!partner) {
      throw new AppError("Mitra tidak ditemukan.", 404);
    }

    const nowIso = new Date().toISOString();
    const isBeliPutus = partner.skema === "BELI_PUTUS";

    let totalQtyKirim = 0;
    let totalTagihanBeliPutus = 0;
    let totalHppKirimExact = 0;

    const createdLocationStocks: Array<{
      loc_stock_id: number;
      batch_id: number;
      kode_batch: string;
      qty_kirim: number;
      waktu_kadaluarsa: string;
    }> = [];

    for (const [productId, reqQty] of qtyByProduct.entries()) {
      const product = db
        .prepare(
          `SELECT product_id, nama_item, harga_jual_default
           FROM products WHERE product_id = ?`
        )
        .get(productId) as
        | { product_id: number; nama_item: string; harga_jual_default: number }
        | undefined;
      if (!product) {
        throw new AppError(`Produk ID ${productId} tidak ditemukan.`, 404);
      }

      const pricingRow = db
        .prepare(
          `SELECT harga_mitra FROM partner_pricing
           WHERE partner_id = ? AND product_id = ?`
        )
        .get(partnerId, productId) as { harga_mitra: number } | undefined;
      const hargaMitra = pricingRow?.harga_mitra ?? product.harga_jual_default;

      const activeBatches = db
        .prepare(
          `SELECT batch_id, kode_batch, qty_sisa_pusat, hpp_per_unit, waktu_kadaluarsa
           FROM production_batches
           WHERE product_id = ? AND status = 'ACTIVE' AND qty_sisa_pusat > 0
           ORDER BY waktu_produksi ASC, batch_id ASC`
        )
        .all(productId) as Array<{
        batch_id: number;
        kode_batch: string;
        qty_sisa_pusat: number;
        hpp_per_unit: number;
        waktu_kadaluarsa: string;
      }>;

      const available = activeBatches.reduce(
        (sum, b) => sum + b.qty_sisa_pusat,
        0
      );
      if (available < reqQty) {
        throw new AppError(
          `Stok ${product.nama_item} di pusat tidak cukup untuk kirim ke ${partner.nama_mitra} (tersedia ${available}, diminta ${reqQty}).`
        );
      }

      totalQtyKirim += reqQty;
      totalTagihanBeliPutus += reqQty * hargaMitra;

      let remaining = reqQty;
      for (const batch of activeBatches) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, batch.qty_sisa_pusat);
        totalHppKirimExact += take * batch.hpp_per_unit;

        const newSisaPusat = batch.qty_sisa_pusat - take;
        db.prepare(
          `UPDATE production_batches
           SET qty_sisa_pusat = ?, status = ?
           WHERE batch_id = ?`
        ).run(newSisaPusat, newSisaPusat === 0 ? "DEPLETED" : "ACTIVE", batch.batch_id);

        // Wariskan waktu_kadaluarsa asli dari batch pusat (FR-09)
        const locStatus = isBeliPutus ? "SETTLED" : "ACTIVE";
        const locSisa = isBeliPutus ? 0 : take;
        const locRes = db
          .prepare(
            `INSERT INTO location_stocks
             (partner_id, batch_id, waktu_kirim, waktu_kadaluarsa, qty_kirim, qty_sisa, hpp_per_unit, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            partnerId,
            batch.batch_id,
            nowIso,
            batch.waktu_kadaluarsa,
            take,
            locSisa,
            batch.hpp_per_unit,
            locStatus
          );

        createdLocationStocks.push({
          loc_stock_id: Number(locRes.lastInsertRowid),
          batch_id: batch.batch_id,
          kode_batch: batch.kode_batch,
          qty_kirim: take,
          waktu_kadaluarsa: batch.waktu_kadaluarsa,
        });

        remaining -= take;
      }
    }

    let beliPutusSettlement: PartnerSettlement | null = null;
    if (isBeliPutus) {
      const requestedStatus: SettlementPayStatus =
        input.status_bayar === "TEMPO" ? "TEMPO" : "LUNAS";
      const dibayar =
        input.total_dibayar !== undefined
          ? toSafeNonNegInt(input.total_dibayar, "Nominal dibayar")
          : requestedStatus === "LUNAS"
            ? totalTagihanBeliPutus
            : 0;
      const finalDibayar = Math.min(dibayar, totalTagihanBeliPutus);
      const finalStatus: SettlementPayStatus =
        finalDibayar >= totalTagihanBeliPutus ? "LUNAS" : "TEMPO";
      const profitPusat = Math.round(
        totalTagihanBeliPutus - totalHppKirimExact
      );

      const stRes = db
        .prepare(
          `INSERT INTO partner_settlements
           (partner_id, tanggal_setoran, qty_laku, qty_sisa_segar, qty_basi, total_tagihan, total_dibayar, beban_waste_pusat, profit_bersih_pusat, status_bayar)
           VALUES (?, ?, ?, 0, 0, ?, ?, 0, ?, ?)`
        )
        .run(
          partnerId,
          nowIso,
          totalQtyKirim,
          totalTagihanBeliPutus,
          finalDibayar,
          profitPusat,
          finalStatus
        );

      const settlementId = Number(stRes.lastInsertRowid);
      if (finalDibayar > 0) {
        db.prepare(
          `INSERT INTO cash_ledger (waktu_catat, tipe, kategori, nominal, referensi_id, catatan)
           VALUES (?, 'IN', 'SETORAN_MITRA', ?, ?, ?)`
        ).run(
          nowIso,
          finalDibayar,
          settlementId,
          `Beli Putus ${partner.nama_mitra} (${totalQtyKirim} pcs)`
        );
      }

      beliPutusSettlement = db
        .prepare(`SELECT * FROM partner_settlements WHERE settlement_id = ?`)
        .get(settlementId) as unknown as PartnerSettlement;
    }

    return {
      partner_id: partnerId,
      nama_mitra: partner.nama_mitra,
      skema: partner.skema,
      total_qty_kirim: totalQtyKirim,
      distributions: createdLocationStocks,
      settlement: beliPutusSettlement,
    };
  });
}

export function settlePartner(
  partnerId: number,
  input: {
    items: Array<{
      product_id: number;
      qty_sisa_segar: number;
      qty_basi: number;
    }>;
    opex_lapak?: number;
    status_bayar?: SettlementPayStatus;
    total_dibayar?: number;
  }
) {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new AppError("Data sisa stok dan basi mitra wajib diisi.");
  }
  const opexLapak = toSafeNonNegInt(input.opex_lapak ?? 0, "OPEX lapak mitra");

  const db = getDb();
  return withTransaction(db, () => {
    const partner = db
      .prepare(`SELECT * FROM partners WHERE partner_id = ?`)
      .get(partnerId) as
      | {
          partner_id: number;
          nama_mitra: string;
          lokasi: string | null;
          skema: PartnerSchema;
          persen_bagi_hasil: number;
          persen_tanggung_waste: number;
        }
      | undefined;

    if (!partner) {
      throw new AppError("Mitra tidak ditemukan.", 404);
    }
    if (partner.skema === "BELI_PUTUS") {
      throw new AppError(
        "Mitra skema Beli Putus dihitung langsung saat pengiriman stok (gunakan menu Lunasi Tempo jika masih tempo)."
      );
    }

    const nowIso = new Date().toISOString();
    let totalQtyLaku = 0;
    let totalQtySisaSegar = 0;
    let totalQtyBasi = 0;

    let totalTagihanKonsinyasi = 0;
    let totalOmzetBagiHasil = 0;
    let totalHppLakuExact = 0;
    let totalHppBasiExact = 0;

    const itemLinesForReceipt: string[] = [];

    for (const item of input.items) {
      const productId = toSafePositiveInt(item.product_id, "Produk");
      const qtySisaSegar = toSafeNonNegInt(item.qty_sisa_segar, "Qty sisa segar");
      const qtyBasi = toSafeNonNegInt(item.qty_basi, "Qty basi");

      const product = db
        .prepare(
          `SELECT product_id, nama_item, harga_jual_default
           FROM products WHERE product_id = ?`
        )
        .get(productId) as
        | { product_id: number; nama_item: string; harga_jual_default: number }
        | undefined;
      if (!product) {
        throw new AppError(`Produk ID ${productId} tidak ditemukan.`, 404);
      }

      const pricingRow = db
        .prepare(
          `SELECT harga_mitra FROM partner_pricing
           WHERE partner_id = ? AND product_id = ?`
        )
        .get(partnerId, productId) as { harga_mitra: number } | undefined;
      const hargaMitra = pricingRow?.harga_mitra ?? product.harga_jual_default;

      const locStocks = db
        .prepare(
          `SELECT ls.loc_stock_id, ls.qty_sisa, ls.hpp_per_unit
           FROM location_stocks ls
           JOIN production_batches pb ON pb.batch_id = ls.batch_id
           WHERE ls.partner_id = ? AND pb.product_id = ? AND ls.status = 'ACTIVE' AND ls.qty_sisa > 0
           ORDER BY ls.waktu_kadaluarsa ASC, ls.loc_stock_id ASC`
        )
        .all(partnerId, productId) as Array<{
        loc_stock_id: number;
        qty_sisa: number;
        hpp_per_unit: number;
      }>;

      const activeQty = locStocks.reduce((sum, s) => sum + s.qty_sisa, 0);
      if (qtySisaSegar + qtyBasi > activeQty) {
        throw new AppError(
          `Sisa segar + basi ${product.nama_item} (${qtySisaSegar + qtyBasi}) melebihi stok di mitra (${activeQty}).`
        );
      }

      const qtyLaku = activeQty - qtySisaSegar - qtyBasi;
      totalQtyLaku += qtyLaku;
      totalQtySisaSegar += qtySisaSegar;
      totalQtyBasi += qtyBasi;

      totalTagihanKonsinyasi += qtyLaku * hargaMitra;
      totalOmzetBagiHasil += qtyLaku * hargaMitra;

      // Potong FIFO pada location_stocks: basi dulu (batch tertua), lalu laku, sisa segar tetap ACTIVE.
      let remBasi = qtyBasi;
      let remLaku = qtyLaku;
      const updateLoc = db.prepare(
        `UPDATE location_stocks SET qty_sisa = ?, status = ? WHERE loc_stock_id = ?`
      );

      for (const ls of locStocks) {
        let avail = ls.qty_sisa;
        const cutBasi = Math.min(remBasi, avail);
        avail -= cutBasi;
        remBasi -= cutBasi;
        totalHppBasiExact += cutBasi * ls.hpp_per_unit;

        const cutLaku = Math.min(remLaku, avail);
        avail -= cutLaku;
        remLaku -= cutLaku;
        totalHppLakuExact += cutLaku * ls.hpp_per_unit;

        if (avail > 0) {
          updateLoc.run(avail, "ACTIVE", ls.loc_stock_id);
        } else if (cutBasi > 0 && cutLaku === 0) {
          updateLoc.run(0, "EXPIRED", ls.loc_stock_id);
        } else {
          updateLoc.run(0, "SETTLED", ls.loc_stock_id);
        }
      }

      itemLinesForReceipt.push(
        `- ${product.nama_item}: Laku ${qtyLaku}, Sisa ${qtySisaSegar}, Basi ${qtyBasi}`
      );
    }

    if (totalQtyLaku === 0 && totalQtyBasi === 0 && totalQtySisaSegar === 0) {
      throw new AppError("Tidak ada stok aktif mitra untuk diselesaikan.");
    }

    let totalTagihan = 0;
    let bebanWastePusat = 0;
    let profitBersihPusat = 0;

    if (partner.skema === "KONSINYASI") {
      // Section 3.5.B
      totalTagihan = totalTagihanKonsinyasi;
      const wasteDitanggung =
        totalHppBasiExact * (partner.persen_tanggung_waste / 100);
      bebanWastePusat = Math.round(wasteDitanggung);
      profitBersihPusat = Math.round(
        totalTagihan - totalHppLakuExact - wasteDitanggung
      );
    } else {
      // Section 3.5.C (BAGI_HASIL)
      const labaLapak =
        totalOmzetBagiHasil -
        totalHppLakuExact -
        opexLapak -
        totalHppBasiExact;
      const porsiPusat = labaLapak * (partner.persen_bagi_hasil / 100);
      bebanWastePusat = Math.round(totalHppBasiExact);
      profitBersihPusat = Math.round(porsiPusat);
      // Setoran mitra mengembalikan modal HPP produk + porsi laba pusat
      totalTagihan = Math.max(
        0,
        Math.round(totalHppLakuExact + totalHppBasiExact + porsiPusat)
      );
    }

    const requestedStatus: SettlementPayStatus =
      input.status_bayar === "TEMPO" ? "TEMPO" : "LUNAS";
    const dibayar =
      input.total_dibayar !== undefined
        ? toSafeNonNegInt(input.total_dibayar, "Nominal dibayar")
        : requestedStatus === "LUNAS"
          ? totalTagihan
          : 0;
    const finalDibayar = Math.min(dibayar, totalTagihan);
    const finalStatus: SettlementPayStatus =
      finalDibayar >= totalTagihan ? "LUNAS" : "TEMPO";

    const stRes = db
      .prepare(
        `INSERT INTO partner_settlements
         (partner_id, tanggal_setoran, qty_laku, qty_sisa_segar, qty_basi, total_tagihan, total_dibayar, beban_waste_pusat, profit_bersih_pusat, status_bayar)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        partnerId,
        nowIso,
        totalQtyLaku,
        totalQtySisaSegar,
        totalQtyBasi,
        totalTagihan,
        finalDibayar,
        bebanWastePusat,
        profitBersihPusat,
        finalStatus
      );

    const settlementId = Number(stRes.lastInsertRowid);
    if (finalDibayar > 0) {
      db.prepare(
        `INSERT INTO cash_ledger (waktu_catat, tipe, kategori, nominal, referensi_id, catatan)
         VALUES (?, 'IN', 'SETORAN_MITRA', ?, ?, ?)`
      ).run(
        nowIso,
        finalDibayar,
        settlementId,
        `Setoran ${partner.nama_mitra} (Laku ${totalQtyLaku}, Basi ${totalQtyBasi})`
      );
    }

    const settlement = db
      .prepare(`SELECT * FROM partner_settlements WHERE settlement_id = ?`)
      .get(settlementId) as unknown as PartnerSettlement;

    const sisaTempo = Math.max(0, totalTagihan - finalDibayar);
    const waReceipt = [
      `*REKAP SETORAN MITRA - CatatUMKM*`,
      `Mitra: ${partner.nama_mitra}${partner.lokasi ? ` (${partner.lokasi})` : ""}`,
      `Tanggal: ${formatDateID(nowIso)}`,
      `Skema: ${partner.skema.replace("_", " ")}`,
      ``,
      `*Rincian Produk:*`,
      ...itemLinesForReceipt,
      ``,
      `Total Laku: ${totalQtyLaku} pcs`,
      `Sisa Segar (Besok): ${totalQtySisaSegar} pcs`,
      `Basi / Rusak: ${totalQtyBasi} pcs`,
      `Total Tagihan Wajib: ${formatRupiah(totalTagihan)}`,
      `Dibayar: ${formatRupiah(finalDibayar)}`,
      ...(sisaTempo > 0 ? [`Sisa Tempo: ${formatRupiah(sisaTempo)}`] : []),
      `Status: ${finalStatus}`,
    ].join("\n");

    return {
      settlement,
      wa_receipt: waReceipt,
    };
  });
}

export function payTempoSettlement(settlementId: number, nominal?: number) {
  const db = getDb();
  return withTransaction(db, () => {
    const st = db
      .prepare(
        `SELECT ps.*, pa.nama_mitra
         FROM partner_settlements ps
         JOIN partners pa ON pa.partner_id = ps.partner_id
         WHERE ps.settlement_id = ?`
      )
      .get(settlementId) as
      | (PartnerSettlement & { nama_mitra: string })
      | undefined;
    if (!st) {
      throw new AppError("Data setoran mitra tidak ditemukan.", 404);
    }

    const sisa = Math.max(0, st.total_tagihan - st.total_dibayar);
    if (sisa <= 0 || st.status_bayar === "LUNAS") {
      throw new AppError("Setoran ini sudah lunas.");
    }

    const payAmount =
      nominal !== undefined
        ? toSafePositiveInt(nominal, "Nominal pelunasan")
        : sisa;
    if (payAmount > sisa) {
      throw new AppError(
        `Nominal bayar (${formatRupiah(payAmount)}) melebihi sisa tempo (${formatRupiah(sisa)}).`
      );
    }

    const newDibayar = st.total_dibayar + payAmount;
    const newStatus: SettlementPayStatus =
      newDibayar >= st.total_tagihan ? "LUNAS" : "TEMPO";
    const nowIso = new Date().toISOString();

    db.prepare(
      `UPDATE partner_settlements
       SET total_dibayar = ?, status_bayar = ?
       WHERE settlement_id = ?`
    ).run(newDibayar, newStatus, settlementId);

    db.prepare(
      `INSERT INTO cash_ledger (waktu_catat, tipe, kategori, nominal, referensi_id, catatan)
       VALUES (?, 'IN', 'SETORAN_MITRA', ?, ?, ?)`
    ).run(
      nowIso,
      payAmount,
      settlementId,
      `Pelunasan tempo ${st.nama_mitra} (#${settlementId})`
    );

    return {
      settlement_id: settlementId,
      nominal_dibayar: payAmount,
      total_dibayar: newDibayar,
      status_bayar: newStatus,
    };
  });
}

// ============================================================================
// DASBOR & LAPORAN KONSOLIDASI & CSV
// ============================================================================

function computeCurrentStockAssets(db: ReturnType<typeof getDb>) {
  const pusatRow = db
    .prepare(
      `SELECT COALESCE(SUM(qty_sisa_pusat * hpp_per_unit), 0) AS nilai
       FROM production_batches
       WHERE status = 'ACTIVE' AND qty_sisa_pusat > 0`
    )
    .get() as { nilai: number };

  const mitraRow = db
    .prepare(
      `SELECT COALESCE(SUM(qty_sisa * hpp_per_unit), 0) AS nilai
       FROM location_stocks
       WHERE status = 'ACTIVE' AND qty_sisa > 0`
    )
    .get() as { nilai: number };

  const pusat = Math.round(pusatRow.nilai);
  const mitra = Math.round(mitraRow.nilai);
  return {
    pusat,
    mitra,
    total: pusat + mitra,
  };
}

function computeCashBalance(db: ReturnType<typeof getDb>): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN tipe = 'IN' THEN nominal ELSE -nominal END), 0) AS saldo
       FROM cash_ledger`
    )
    .get() as { saldo: number };
  return Math.round(row.saldo);
}

export function getDashboardSummary(): DashboardSummary {
  const db = getDb();
  const { startIso, endIso } = getLocalDateRange("daily");

  const saldoKas = computeCashBalance(db);
  const assets = computeCurrentStockAssets(db);

  const salesRow = db
    .prepare(
      `SELECT COALESCE(SUM(total_omzet), 0) AS omzet,
              COALESCE(SUM(total_hpp), 0) AS hpp
       FROM sales_transactions
       WHERE waktu_transaksi >= ? AND waktu_transaksi <= ?`
    )
    .get(startIso, endIso) as { omzet: number; hpp: number };

  const opexRow = db
    .prepare(
      `SELECT COALESCE(SUM(nominal), 0) AS total_opex
       FROM cash_ledger
       WHERE kategori = 'OPEX_HARIAN' AND waktu_catat >= ? AND waktu_catat <= ?`
    )
    .get(startIso, endIso) as { total_opex: number };

  const wasteRow = db
    .prepare(
      `SELECT COALESCE(SUM(total_kerugian), 0) AS total_waste
       FROM waste_logs
       WHERE waktu_buang >= ? AND waktu_buang <= ?`
    )
    .get(startIso, endIso) as { total_waste: number };

  const todaySettlements = db
    .prepare(
      `SELECT ps.*, pa.nama_mitra, pa.skema
       FROM partner_settlements ps
       JOIN partners pa ON pa.partner_id = ps.partner_id
       WHERE ps.tanggal_setoran >= ? AND ps.tanggal_setoran <= ?
       ORDER BY ps.tanggal_setoran DESC, ps.settlement_id DESC`
    )
    .all(startIso, endIso) as unknown as PartnerSettlement[];

  const profitMitraHariIni = todaySettlements.reduce(
    (sum, s) => sum + s.profit_bersih_pusat,
    0
  );
  const omzetPusat = Math.round(salesRow.omzet);
  const hppPusat = Math.round(salesRow.hpp);
  const opexHariIni = Math.round(opexRow.total_opex);
  const wastePusatHariIni = Math.round(wasteRow.total_waste);

  const profitPusat =
    omzetPusat - hppPusat - opexHariIni - wastePusatHariIni;
  const profitBersihHariIni = profitPusat + profitMitraHariIni;

  // Radar Kesegaran Stok (Pusat & Mitra aktif)
  const pusatBatches = db
    .prepare(
      `SELECT pb.batch_id, pb.kode_batch, pb.product_id, pb.qty_sisa_pusat, pb.hpp_per_unit,
              pb.waktu_produksi, pb.waktu_kadaluarsa, p.nama_item
       FROM production_batches pb
       JOIN products p ON p.product_id = pb.product_id
       WHERE pb.status = 'ACTIVE' AND pb.qty_sisa_pusat > 0`
    )
    .all() as Array<{
    batch_id: number;
    kode_batch: string;
    product_id: number;
    qty_sisa_pusat: number;
    hpp_per_unit: number;
    waktu_produksi: string;
    waktu_kadaluarsa: string;
    nama_item: string;
  }>;

  const mitraStocks = db
    .prepare(
      `SELECT ls.loc_stock_id, ls.partner_id, ls.batch_id, ls.qty_sisa, ls.hpp_per_unit,
              ls.waktu_kadaluarsa, pa.nama_mitra, pb.kode_batch, pb.product_id,
              pb.waktu_produksi, p.nama_item
       FROM location_stocks ls
       JOIN partners pa ON pa.partner_id = ls.partner_id
       JOIN production_batches pb ON pb.batch_id = ls.batch_id
       JOIN products p ON p.product_id = pb.product_id
       WHERE ls.status = 'ACTIVE' AND ls.qty_sisa > 0`
    )
    .all() as Array<{
    loc_stock_id: number;
    partner_id: number;
    batch_id: number;
    qty_sisa: number;
    hpp_per_unit: number;
    waktu_kadaluarsa: string;
    nama_mitra: string;
    kode_batch: string;
    product_id: number;
    waktu_produksi: string;
    nama_item: string;
  }>;

  const nowMs = Date.now();
  const radar: FreshnessRadarItem[] = [
    ...pusatBatches.map((b) => ({
      key: `pusat-${b.batch_id}`,
      source: "PUSAT" as const,
      batch_id: b.batch_id,
      loc_stock_id: null,
      partner_id: null,
      lokasi_label: "Dapur Pusat",
      kode_batch: b.kode_batch,
      product_id: b.product_id,
      nama_item: b.nama_item,
      qty_sisa: b.qty_sisa_pusat,
      hpp_per_unit: b.hpp_per_unit,
      waktu_produksi: b.waktu_produksi,
      waktu_kadaluarsa: b.waktu_kadaluarsa,
      freshness: getFreshness(b.waktu_produksi, b.waktu_kadaluarsa, nowMs),
    })),
    ...mitraStocks.map((m) => ({
      key: `mitra-${m.loc_stock_id}`,
      source: "MITRA" as const,
      batch_id: m.batch_id,
      loc_stock_id: m.loc_stock_id,
      partner_id: m.partner_id,
      lokasi_label: `Mitra: ${m.nama_mitra}`,
      kode_batch: m.kode_batch,
      product_id: m.product_id,
      nama_item: m.nama_item,
      qty_sisa: m.qty_sisa,
      hpp_per_unit: m.hpp_per_unit,
      waktu_produksi: m.waktu_produksi,
      waktu_kadaluarsa: m.waktu_kadaluarsa,
      freshness: getFreshness(m.waktu_produksi, m.waktu_kadaluarsa, nowMs),
    })),
  ];

  const rank = { MERAH: 0, KUNING: 1, HIJAU: 2 };
  radar.sort((a, b) => {
    const diff = rank[a.freshness.level] - rank[b.freshness.level];
    if (diff !== 0) return diff;
    return a.freshness.remainingHours - b.freshness.remainingHours;
  });

  const totalTagihanMitra = todaySettlements.reduce(
    (s, r) => s + r.total_tagihan,
    0
  );
  const totalDibayarMitra = todaySettlements.reduce(
    (s, r) => s + r.total_dibayar,
    0
  );

  return {
    saldo_kas_riil: saldoKas,
    profit_bersih_hari_ini: profitBersihHariIni,
    omzet_pusat_hari_ini: omzetPusat,
    hpp_terjual_pusat_hari_ini: hppPusat,
    opex_hari_ini: opexHariIni,
    waste_pusat_hari_ini: wastePusatHariIni,
    profit_mitra_hari_ini: profitMitraHariIni,
    nilai_aset_stok_pusat: assets.pusat,
    nilai_aset_stok_mitra: assets.mitra,
    total_nilai_aset_stok: assets.total,
    radar_kesegaran: radar,
    setoran_mitra_hari_ini: {
      jumlah_setoran: todaySettlements.length,
      total_tagihan: totalTagihanMitra,
      total_dibayar: totalDibayarMitra,
      total_tempo: Math.max(0, totalTagihanMitra - totalDibayarMitra),
      items: todaySettlements,
    },
  };
}

export function getConsolidatedReport(range: ReportRange): ConsolidatedReport {
  const db = getDb();
  const { startIso, endIso, label } = getLocalDateRange(range);

  const saldoKas = computeCashBalance(db);
  const assets = computeCurrentStockAssets(db);

  const ledgerEntries = db
    .prepare(
      `SELECT * FROM cash_ledger
       WHERE waktu_catat >= ? AND waktu_catat <= ?
       ORDER BY waktu_catat DESC, ledger_id DESC`
    )
    .all(startIso, endIso) as unknown as CashLedgerEntry[];

  const kasMasuk = ledgerEntries
    .filter((l) => l.tipe === "IN")
    .reduce((s, l) => s + l.nominal, 0);
  const kasKeluar = ledgerEntries
    .filter((l) => l.tipe === "OUT")
    .reduce((s, l) => s + l.nominal, 0);

  const salesRow = db
    .prepare(
      `SELECT COALESCE(SUM(total_omzet), 0) AS omzet,
              COALESCE(SUM(total_hpp), 0) AS hpp
       FROM sales_transactions
       WHERE waktu_transaksi >= ? AND waktu_transaksi <= ?`
    )
    .get(startIso, endIso) as { omzet: number; hpp: number };

  const opexHarian = ledgerEntries
    .filter((l) => l.kategori === "OPEX_HARIAN")
    .reduce((s, l) => s + l.nominal, 0);

  const wasteLogs = db
    .prepare(
      `SELECT wl.*, pb.kode_batch, p.nama_item
       FROM waste_logs wl
       JOIN production_batches pb ON pb.batch_id = wl.batch_id
       JOIN products p ON p.product_id = pb.product_id
       WHERE wl.waktu_buang >= ? AND wl.waktu_buang <= ?
       ORDER BY wl.waktu_buang DESC, wl.waste_id DESC`
    )
    .all(startIso, endIso) as unknown as WasteLog[];

  const kerugianWastePusat = Math.round(
    wasteLogs.reduce((s, w) => s + w.total_kerugian, 0)
  );

  const settlements = db
    .prepare(
      `SELECT ps.*, pa.nama_mitra, pa.skema
       FROM partner_settlements ps
       JOIN partners pa ON pa.partner_id = ps.partner_id
       WHERE ps.tanggal_setoran >= ? AND ps.tanggal_setoran <= ?
       ORDER BY ps.tanggal_setoran DESC, ps.settlement_id DESC`
    )
    .all(startIso, endIso) as unknown as PartnerSettlement[];

  const profitSemuaMitra = settlements.reduce(
    (s, r) => s + r.profit_bersih_pusat,
    0
  );
  const bebanWasteMitra = settlements.reduce(
    (s, r) => s + r.beban_waste_pusat,
    0
  );

  const omzetPusat = Math.round(salesRow.omzet);
  const hppPusat = Math.round(salesRow.hpp);
  const profitPusat = omzetPusat - hppPusat - opexHarian - kerugianWastePusat;
  const totalProfitUsaha = profitPusat + profitSemuaMitra;

  const tempoRow = db
    .prepare(
      `SELECT COALESCE(SUM(total_tagihan - total_dibayar), 0) AS tempo
       FROM partner_settlements
       WHERE status_bayar = 'TEMPO'`
    )
    .get() as { tempo: number };

  return {
    range,
    label,
    start_iso: startIso,
    end_iso: endIso,
    saldo_kas_riil: saldoKas,
    arus_kas_masuk: kasMasuk,
    arus_kas_keluar: kasKeluar,
    omzet_pusat: omzetPusat,
    hpp_pusat: hppPusat,
    opex_harian: opexHarian,
    kerugian_waste_pusat: kerugianWastePusat,
    profit_pusat: profitPusat,
    profit_semua_mitra: profitSemuaMitra,
    beban_waste_mitra: bebanWasteMitra,
    total_profit_usaha: totalProfitUsaha,
    nilai_aset_stok_pusat: assets.pusat,
    nilai_aset_stok_mitra: assets.mitra,
    total_nilai_aset_stok: assets.total,
    total_piutang_tempo: Math.max(0, Math.round(tempoRow.tempo)),
    ledger_entries: ledgerEntries,
    settlements,
    waste_logs: wasteLogs,
  };
}

export function buildReportCsv(range: ReportRange): string {
  const report = getConsolidatedReport(range);
  const lines: string[] = [];

  lines.push("RINGKASAN LAPORAN KONSOLIDASI CATATUMKM");
  lines.push(`Periode,${csvCell(report.label)}`);
  lines.push(`Saldo Kas Riil (Saat Ini),${report.saldo_kas_riil}`);
  lines.push(`Arus Kas Masuk (Periode),${report.arus_kas_masuk}`);
  lines.push(`Arus Kas Keluar (Periode),${report.arus_kas_keluar}`);
  lines.push(`Omzet Lapak Pusat,${report.omzet_pusat}`);
  lines.push(`Total HPP Terjual Pusat (FIFO),${report.hpp_pusat}`);
  lines.push(`OPEX Harian,${report.opex_harian}`);
  lines.push(`Kerugian Waste Pusat,${report.kerugian_waste_pusat}`);
  lines.push(`Profit Bersih Pusat,${report.profit_pusat}`);
  lines.push(`Profit Semua Mitra,${report.profit_semua_mitra}`);
  lines.push(`Total Profit Konsolidasi Usaha,${report.total_profit_usaha}`);
  lines.push(`Nilai Aset Sisa Stok Pusat,${report.nilai_aset_stok_pusat}`);
  lines.push(`Nilai Aset Sisa Stok Mitra,${report.nilai_aset_stok_mitra}`);
  lines.push(`Total Piutang Tempo Mitra,${report.total_piutang_tempo}`);
  lines.push("");

  lines.push("RIWAYAT ARUS KAS (CASH LEDGER)");
  lines.push("ID,Waktu,Tipe,Kategori,Nominal,Catatan");
  for (const row of report.ledger_entries) {
    lines.push(
      [
        row.ledger_id,
        csvCell(formatDateID(row.waktu_catat)),
        row.tipe,
        row.kategori,
        row.nominal,
        csvCell(row.catatan),
      ].join(",")
    );
  }
  lines.push("");

  lines.push("SETORAN MITRA");
  lines.push(
    "ID,Tanggal,Mitra,Skema,Qty Laku,Sisa Segar,Basi,Tagihan,Dibayar,Beban Waste Pusat,Profit Bersih Pusat,Status"
  );
  for (const st of report.settlements) {
    lines.push(
      [
        st.settlement_id,
        csvCell(formatDateID(st.tanggal_setoran)),
        csvCell(st.nama_mitra),
        st.skema ?? "",
        st.qty_laku,
        st.qty_sisa_segar,
        st.qty_basi,
        st.total_tagihan,
        st.total_dibayar,
        st.beban_waste_pusat,
        st.profit_bersih_pusat,
        st.status_bayar,
      ].join(",")
    );
  }
  lines.push("");

  lines.push("RIWAYAT WASTE PUSAT");
  lines.push("ID,Waktu,Kode Batch,Produk,Qty Basi,HPP/Unit,Total Kerugian,Catatan");
  for (const w of report.waste_logs) {
    lines.push(
      [
        w.waste_id,
        csvCell(formatDateID(w.waktu_buang)),
        csvCell(w.kode_batch),
        csvCell(w.nama_item),
        w.qty_basi,
        w.hpp_per_unit,
        Math.round(w.total_kerugian),
        csvCell(w.catatan),
      ].join(",")
    );
  }

  // BOM UTF-8 agar Excel Windows langsung membaca kolom dengan rapi
  return "\uFEFF" + lines.join("\r\n");
}
