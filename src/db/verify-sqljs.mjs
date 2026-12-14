import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import initSqlJs from "sql.js";

const SQL = await initSqlJs();
const schemaPath = path.join(process.cwd(), "src", "db", "schema.sql");
const schemaSql = fs.readFileSync(schemaPath, "utf-8");

const db = new SQL.Database();
db.exec("PRAGMA foreign_keys = ON;");
db.exec(schemaSql);
db.exec("PRAGMA user_version = 1;");

// 1. Cek 10 tabel terbentuk
const tableRes = db.exec(
  `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
);
const tables = tableRes[0].values.map((r) => String(r[0]));
assert.deepEqual(tables, [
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
]);

// 2. Cek foreign key aktif
assert.throws(() => {
  db.run(
    `INSERT INTO production_batches
     (kode_batch, product_id, waktu_produksi, waktu_kadaluarsa, qty_awal, qty_sisa_pusat, total_modal_bahan, hpp_per_unit)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ["INV-01", 999, "2026-12-14T00:00:00.000Z", "2026-12-17T00:00:00.000Z", 10, 10, 5000, 500]
  );
}, /FOREIGN KEY constraint failed/);

// 3. Cek transaksi BEGIN IMMEDIATE, FIFO & presisi REAL
db.exec("BEGIN IMMEDIATE;");
db.run(
  `INSERT INTO products (nama_item, harga_jual_default, batas_simpan_jam) VALUES (?, ?, ?)`,
  ["Sempol Ayam", 1000, 72]
);
const prodId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
db.run(
  `INSERT INTO production_batches
   (kode_batch, product_id, waktu_produksi, waktu_kadaluarsa, qty_awal, qty_sisa_pusat, total_modal_bahan, hpp_per_unit)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ["SMP-LAMA", prodId, "2026-12-12T06:00:00.000Z", "2026-12-15T06:00:00.000Z", 3, 3, 2000, 2000 / 3]
);
db.run(
  `INSERT INTO production_batches
   (kode_batch, product_id, waktu_produksi, waktu_kadaluarsa, qty_awal, qty_sisa_pusat, total_modal_bahan, hpp_per_unit)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ["SMP-BARU", prodId, "2026-12-14T06:00:00.000Z", "2026-12-17T06:00:00.000Z", 10, 10, 5000, 500]
);
db.exec("COMMIT;");

const fifoStmt = db.prepare(
  `SELECT kode_batch, hpp_per_unit FROM production_batches
   WHERE product_id = ? AND status = 'ACTIVE'
   ORDER BY waktu_produksi ASC, batch_id ASC`
);
fifoStmt.bind([prodId]);
assert.ok(fifoStmt.step());
const first = fifoStmt.getAsObject();
fifoStmt.free();
assert.equal(first.kode_batch, "SMP-LAMA");
assert.ok(Math.abs(Number(first.hpp_per_unit) - 666.666666) < 0.001);

// 4. Cek ekspor binary & restore integrity check
const exported = db.export();
assert.ok(exported.byteLength > 1024);
assert.equal(
  new TextDecoder("ascii").decode(exported.subarray(0, 16)),
  "SQLite format 3\0"
);

const restored = new SQL.Database(exported);
const integrity = restored.exec("PRAGMA integrity_check;")[0].values[0][0];
assert.equal(integrity, "ok");
const batchCount = restored.exec("SELECT COUNT(*) FROM production_batches")[0].values[0][0];
assert.equal(batchCount, 2);

restored.close();
db.close();
console.log("sql.js verification passed: 10 tables, FK, BEGIN IMMEDIATE, FIFO & binary backup/restore OK.");
