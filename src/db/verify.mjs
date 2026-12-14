import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const schemaPath = path.join(process.cwd(), "src", "db", "schema.sql");
const schemaSql = fs.readFileSync(schemaPath, "utf-8");

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys = ON;");
db.exec(schemaSql);
db.exec("PRAGMA user_version = 1;");

// 1. Pastikan seluruh 10 tabel (9 PRD + waste_logs) terbuat
const tables = db
  .prepare(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
  )
  .all()
  .map((row) => row.name);

const expectedTables = [
  "cash_ledger",
  "location_stocks",
  "partner_pricing",
  "partner_settlements",
  "partners",
  "production_batches",
  "products",
  "sales_batch_allocations",
  "sales_transactions",
  "waste_logs",
];
assert.deepEqual(tables, expectedTables, "Semua 10 tabel skema CatatUMKM harus terbuat");

// 2. Pastikan PRAGMA user_version aktif
const ver = db.prepare("PRAGMA user_version;").get();
assert.equal(ver.user_version, 1, "PRAGMA user_version harus bernilai 1");

// 3. Pastikan foreign key constraint aktif (production_batches -> products)
assert.throws(
  () => {
    db.prepare(
      `INSERT INTO production_batches
       (kode_batch, product_id, waktu_produksi, waktu_kadaluarsa, qty_awal, qty_sisa_pusat, total_modal_bahan, hpp_per_unit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run("INV-01", 999, "2026-12-14T00:00:00.000Z", "2026-12-17T00:00:00.000Z", 10, 10, 5000, 500);
  },
  /FOREIGN KEY constraint failed/,
  "Insert batch dengan product_id tidak valid harus ditolak FK"
);

// 4. Pastikan urutan FIFO (waktu_produksi ASC) dan HPP REAL presisi berjalan benar
const prodId = Number(
  db
    .prepare(
      `INSERT INTO products (nama_item, harga_jual_default, batas_simpan_jam) VALUES (?, ?, ?)`
    )
    .run("Sempol Ayam", 1000, 72).lastInsertRowid
);

db.prepare(
  `INSERT INTO production_batches
   (kode_batch, product_id, waktu_produksi, waktu_kadaluarsa, qty_awal, qty_sisa_pusat, total_modal_bahan, hpp_per_unit)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
).run("SMP-LAMA", prodId, "2026-12-12T06:00:00.000Z", "2026-12-15T06:00:00.000Z", 3, 3, 2000, 2000 / 3);

db.prepare(
  `INSERT INTO production_batches
   (kode_batch, product_id, waktu_produksi, waktu_kadaluarsa, qty_awal, qty_sisa_pusat, total_modal_bahan, hpp_per_unit)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
).run("SMP-BARU", prodId, "2026-12-14T06:00:00.000Z", "2026-12-17T06:00:00.000Z", 10, 10, 5000, 500);

const fifoOrder = db
  .prepare(
    `SELECT kode_batch, hpp_per_unit FROM production_batches
     WHERE product_id = ? AND status = 'ACTIVE'
     ORDER BY waktu_produksi ASC, batch_id ASC`
  )
  .all(prodId);

assert.equal(fifoOrder[0].kode_batch, "SMP-LAMA", "Batch tertua harus berada di urutan pertama FIFO");
assert.ok(Math.abs(fifoOrder[0].hpp_per_unit - 666.666666) < 0.001, "HPP REAL harus presisi desimal");

// 5. Pastikan VACUUM INTO bekerja di Node SQLite pada file sementara
const tmpDir = path.join(process.cwd(), "data");
if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
const tmpFile = path.join(tmpDir, "verify-vacuum-tmp.db");
try {
  const escaped = tmpFile.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}';`);
  const stat = fs.statSync(tmpFile);
  assert.ok(stat.size > 1024, "File hasil VACUUM INTO harus valid");
} finally {
  if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
}

console.log("DB schema verification passed: 10 tables, user_version=1, FK, FIFO & VACUUM INTO OK.");
