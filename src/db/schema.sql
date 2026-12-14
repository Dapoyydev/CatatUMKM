-- Skema Database SQLite Lokal — CatatUMKM (FIFO & Multi-Mitra)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS products (
    product_id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_item TEXT NOT NULL,
    harga_jual_default INTEGER NOT NULL,
    batas_simpan_jam INTEGER DEFAULT 72,
    is_active INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS production_batches (
    batch_id INTEGER PRIMARY KEY AUTOINCREMENT,
    kode_batch TEXT NOT NULL,
    product_id INTEGER NOT NULL,
    waktu_produksi TEXT NOT NULL,
    waktu_kadaluarsa TEXT NOT NULL,
    qty_awal INTEGER NOT NULL,
    qty_sisa_pusat INTEGER NOT NULL,
    total_modal_bahan INTEGER NOT NULL,
    hpp_per_unit REAL NOT NULL,
    status TEXT DEFAULT 'ACTIVE', -- 'ACTIVE', 'DEPLETED', 'EXPIRED'
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);

CREATE TABLE IF NOT EXISTS partners (
    partner_id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_mitra TEXT NOT NULL,
    lokasi TEXT,
    skema TEXT NOT NULL, -- 'BELI_PUTUS', 'KONSINYASI', 'BAGI_HASIL'
    persen_bagi_hasil REAL DEFAULT 0,
    persen_tanggung_waste REAL DEFAULT 100,
    is_active INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS partner_pricing (
    pricing_id INTEGER PRIMARY KEY AUTOINCREMENT,
    partner_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    harga_mitra INTEGER NOT NULL,
    FOREIGN KEY (partner_id) REFERENCES partners(partner_id),
    FOREIGN KEY (product_id) REFERENCES products(product_id),
    UNIQUE (partner_id, product_id)
);

CREATE TABLE IF NOT EXISTS location_stocks (
    loc_stock_id INTEGER PRIMARY KEY AUTOINCREMENT,
    partner_id INTEGER NOT NULL,
    batch_id INTEGER NOT NULL,
    waktu_kirim TEXT NOT NULL,
    waktu_kadaluarsa TEXT NOT NULL,
    qty_kirim INTEGER NOT NULL,
    qty_sisa INTEGER NOT NULL,
    hpp_per_unit REAL NOT NULL,
    status TEXT DEFAULT 'ACTIVE', -- 'ACTIVE', 'SETTLED', 'EXPIRED'
    FOREIGN KEY (partner_id) REFERENCES partners(partner_id),
    FOREIGN KEY (batch_id) REFERENCES production_batches(batch_id)
);

CREATE TABLE IF NOT EXISTS sales_transactions (
    trx_id INTEGER PRIMARY KEY AUTOINCREMENT,
    waktu_transaksi TEXT NOT NULL,
    total_omzet INTEGER NOT NULL,
    total_hpp INTEGER NOT NULL,
    metode_bayar TEXT DEFAULT 'TUNAI' -- 'TUNAI', 'QRIS'
);

CREATE TABLE IF NOT EXISTS sales_batch_allocations (
    alloc_id INTEGER PRIMARY KEY AUTOINCREMENT,
    trx_id INTEGER NOT NULL,
    batch_id INTEGER NOT NULL,
    qty_terpotong INTEGER NOT NULL,
    hpp_tercatat REAL NOT NULL,
    FOREIGN KEY (trx_id) REFERENCES sales_transactions(trx_id),
    FOREIGN KEY (batch_id) REFERENCES production_batches(batch_id)
);

CREATE TABLE IF NOT EXISTS partner_settlements (
    settlement_id INTEGER PRIMARY KEY AUTOINCREMENT,
    partner_id INTEGER NOT NULL,
    tanggal_setoran TEXT NOT NULL,
    qty_laku INTEGER NOT NULL,
    qty_sisa_segar INTEGER NOT NULL,
    qty_basi INTEGER NOT NULL,
    total_tagihan INTEGER NOT NULL,
    total_dibayar INTEGER NOT NULL,
    beban_waste_pusat INTEGER NOT NULL,
    profit_bersih_pusat INTEGER NOT NULL,
    status_bayar TEXT DEFAULT 'LUNAS', -- 'LUNAS', 'TEMPO'
    FOREIGN KEY (partner_id) REFERENCES partners(partner_id)
);

CREATE TABLE IF NOT EXISTS cash_ledger (
    ledger_id INTEGER PRIMARY KEY AUTOINCREMENT,
    waktu_catat TEXT NOT NULL,
    tipe TEXT NOT NULL, -- 'IN', 'OUT'
    kategori TEXT NOT NULL, -- 'BELANJA_BAHAN', 'OPEX_HARIAN', 'JUALAN_PUSAT', 'SETORAN_MITRA'
    nominal INTEGER NOT NULL,
    referensi_id INTEGER,
    catatan TEXT
);

-- Tabel pencatatan tanggal & nominal waste pusat agar laporan laba rugi periodik akurat tanpa menyentuh cash_ledger
CREATE TABLE IF NOT EXISTS waste_logs (
    waste_id INTEGER PRIMARY KEY AUTOINCREMENT,
    waktu_buang TEXT NOT NULL,
    batch_id INTEGER NOT NULL,
    qty_basi INTEGER NOT NULL,
    hpp_per_unit REAL NOT NULL,
    total_kerugian REAL NOT NULL,
    catatan TEXT,
    FOREIGN KEY (batch_id) REFERENCES production_batches(batch_id)
);

CREATE INDEX IF NOT EXISTS idx_batches_fifo ON production_batches(product_id, status, waktu_produksi ASC);
CREATE INDEX IF NOT EXISTS idx_loc_stocks_fifo ON location_stocks(partner_id, status, waktu_kadaluarsa ASC);
CREATE INDEX IF NOT EXISTS idx_ledger_waktu ON cash_ledger(waktu_catat DESC);
CREATE INDEX IF NOT EXISTS idx_waste_waktu ON waste_logs(waktu_buang DESC);
