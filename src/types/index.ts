export type BatchStatus = "ACTIVE" | "DEPLETED" | "EXPIRED";
export type PartnerSchema = "BELI_PUTUS" | "KONSINYASI" | "BAGI_HASIL";
export type LocationStockStatus = "ACTIVE" | "SETTLED" | "EXPIRED";
export type PaymentMethod = "TUNAI" | "QRIS";
export type SettlementPayStatus = "LUNAS" | "TEMPO";
export type LedgerType = "IN" | "OUT";
export type LedgerCategory =
  | "BELANJA_BAHAN"
  | "OPEX_HARIAN"
  | "JUALAN_PUSAT"
  | "SETORAN_MITRA";
export type FreshnessLevel = "HIJAU" | "KUNING" | "MERAH";
export type ReportRange = "daily" | "weekly" | "monthly";
export type AppTab = "beranda" | "kasir" | "stok" | "mitra";

export interface FreshnessStatus {
  level: FreshnessLevel;
  label: string;
  ageHours: number;
  remainingHours: number;
  isExpired: boolean;
}

export interface Product {
  product_id: number;
  nama_item: string;
  harga_jual_default: number;
  batas_simpan_jam: number;
  is_active: 0 | 1;
}

export interface ProductWithStock extends Product {
  stok_pusat_aktif: number;
  active_batches: Array<{
    batch_id: number;
    kode_batch: string;
    qty_sisa_pusat: number;
    hpp_per_unit: number;
    waktu_produksi: string;
    waktu_kadaluarsa: string;
  }>;
}

export interface ProductionBatch {
  batch_id: number;
  kode_batch: string;
  product_id: number;
  waktu_produksi: string;
  waktu_kadaluarsa: string;
  qty_awal: number;
  qty_sisa_pusat: number;
  total_modal_bahan: number;
  hpp_per_unit: number;
  status: BatchStatus;
}

export interface LocationStockView {
  loc_stock_id: number;
  partner_id: number;
  nama_mitra: string;
  skema: PartnerSchema;
  batch_id: number;
  kode_batch: string;
  product_id: number;
  nama_item: string;
  waktu_produksi: string;
  waktu_kirim: string;
  waktu_kadaluarsa: string;
  qty_kirim: number;
  qty_sisa: number;
  hpp_per_unit: number;
  status: LocationStockStatus;
  freshness: FreshnessStatus;
}

export interface WasteLog {
  waste_id: number;
  waktu_buang: string;
  batch_id: number;
  kode_batch?: string;
  nama_item?: string;
  qty_basi: number;
  hpp_per_unit: number;
  total_kerugian: number;
  catatan: string | null;
}

export interface BatchDetail extends ProductionBatch {
  nama_item: string;
  harga_jual_default: number;
  freshness: FreshnessStatus;
  distributions: LocationStockView[];
  wastes: WasteLog[];
}

export interface PartnerPricing {
  pricing_id: number;
  partner_id: number;
  product_id: number;
  nama_item: string;
  harga_jual_default: number;
  harga_mitra: number;
}

export interface PartnerSettlement {
  settlement_id: number;
  partner_id: number;
  nama_mitra?: string;
  skema?: PartnerSchema;
  tanggal_setoran: string;
  qty_laku: number;
  qty_sisa_segar: number;
  qty_basi: number;
  total_tagihan: number;
  total_dibayar: number;
  beban_waste_pusat: number;
  profit_bersih_pusat: number;
  status_bayar: SettlementPayStatus;
}

export interface PartnerActiveProductSummary {
  product_id: number;
  nama_item: string;
  harga_jual_default: number;
  harga_mitra: number;
  qty_sisa: number;
  nilai_aset_hpp: number;
  worst_freshness: FreshnessStatus;
}

export interface PartnerDetail {
  partner_id: number;
  nama_mitra: string;
  lokasi: string | null;
  skema: PartnerSchema;
  persen_bagi_hasil: number;
  persen_tanggung_waste: number;
  is_active: 0 | 1;
  pricing: PartnerPricing[];
  active_stocks: LocationStockView[];
  active_by_product: PartnerActiveProductSummary[];
  recent_settlements: PartnerSettlement[];
  total_tempo_terhutang: number;
}

export interface SalesTransaction {
  trx_id: number;
  waktu_transaksi: string;
  total_omzet: number;
  total_hpp: number;
  metode_bayar: PaymentMethod;
}

export interface CashLedgerEntry {
  ledger_id: number;
  waktu_catat: string;
  tipe: LedgerType;
  kategori: LedgerCategory;
  nominal: number;
  referensi_id: number | null;
  catatan: string | null;
}

export interface FreshnessRadarItem {
  key: string;
  source: "PUSAT" | "MITRA";
  batch_id: number;
  loc_stock_id: number | null;
  partner_id: number | null;
  lokasi_label: string;
  kode_batch: string;
  product_id: number;
  nama_item: string;
  qty_sisa: number;
  hpp_per_unit: number;
  waktu_produksi: string;
  waktu_kadaluarsa: string;
  freshness: FreshnessStatus;
}

export interface DashboardSummary {
  saldo_kas_riil: number;
  profit_bersih_hari_ini: number;
  omzet_pusat_hari_ini: number;
  hpp_terjual_pusat_hari_ini: number;
  opex_hari_ini: number;
  waste_pusat_hari_ini: number;
  profit_mitra_hari_ini: number;
  nilai_aset_stok_pusat: number;
  nilai_aset_stok_mitra: number;
  total_nilai_aset_stok: number;
  radar_kesegaran: FreshnessRadarItem[];
  setoran_mitra_hari_ini: {
    jumlah_setoran: number;
    total_tagihan: number;
    total_dibayar: number;
    total_tempo: number;
    items: PartnerSettlement[];
  };
}

export interface ConsolidatedReport {
  range: ReportRange;
  label: string;
  start_iso: string;
  end_iso: string;
  saldo_kas_riil: number;
  arus_kas_masuk: number;
  arus_kas_keluar: number;
  omzet_pusat: number;
  hpp_pusat: number;
  opex_harian: number;
  kerugian_waste_pusat: number;
  profit_pusat: number;
  profit_semua_mitra: number;
  beban_waste_mitra: number;
  total_profit_usaha: number;
  nilai_aset_stok_pusat: number;
  nilai_aset_stok_mitra: number;
  total_nilai_aset_stok: number;
  total_piutang_tempo: number;
  ledger_entries: CashLedgerEntry[];
  settlements: PartnerSettlement[];
  waste_logs: WasteLog[];
}

export type ProductionBatchInput =
  | {
      mode: "SINGLE";
      product_id: number;
      qty_awal: number;
      total_modal_bahan: number;
      waktu_produksi?: string;
      kode_batch?: string;
    }
  | {
      mode: "MIXED";
      total_modal_adonan: number;
      waktu_produksi?: string;
      items: Array<{
        product_id: number;
        qty_awal: number;
        bahan_tambahan_khusus: number;
      }>;
    };
