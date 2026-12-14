import type { FreshnessLevel, FreshnessStatus, ReportRange } from "@/types";

const rupiahFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const hppFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Format nominal Rupiah bulat untuk tampilan total akhir & saldo kas. */
export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return rupiahFormatter.format(safe);
}

/** Format HPP per unit dengan presisi desimal hingga 2 angka (sesuai NFR presisi REAL). */
export function formatHpp(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return hppFormatter.format(safe);
}

/** Format tanggal + jam lokal Indonesia yang ringkas. */
export function formatDateID(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) {
    return dateStr;
  }
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** Format jam:menit lokal Indonesia. */
export function formatTimeID(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) {
    return dateStr;
  }
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Hitung status kesegaran batch berdasarkan umur produk sejak waktu_produksi:
 * - HIJAU : 0 - 24 jam (Segar / Baru)
 * - KUNING: > 24 - 48 jam (Prioritas Jual)
 * - MERAH : > 48 jam atau melewati batas kadaluarsa (Kritis - Segera Habiskan / Buang Basi)
 */
export function getFreshness(
  waktuProduksi: string,
  waktuKadaluarsa: string,
  nowMs: number = Date.now()
): FreshnessStatus {
  const prodMs = new Date(waktuProduksi).getTime();
  const expMs = new Date(waktuKadaluarsa).getTime();

  if (Number.isNaN(prodMs) || Number.isNaN(expMs)) {
    return {
      level: "HIJAU",
      label: "Segar",
      ageHours: 0,
      remainingHours: 72,
      isExpired: false,
    };
  }

  const ageHours = Math.max(0, (nowMs - prodMs) / 3_600_000);
  const remainingHours = (expMs - nowMs) / 3_600_000;
  const isExpired = nowMs >= expMs;

  let level: FreshnessLevel = "HIJAU";
  let label = "Segar (0-24j)";

  if (isExpired || ageHours >= 48) {
    level = "MERAH";
    label = isExpired
      ? "Kadaluwarsa (>72j)"
      : "Kritis (48-72j)";
  } else if (ageHours >= 24) {
    level = "KUNING";
    label = "Prioritas (24-48j)";
  }

  return {
    level,
    label,
    ageHours: Number(ageHours.toFixed(1)),
    remainingHours: Number(remainingHours.toFixed(1)),
    isExpired,
  };
}

/** Hitung rentang waktu lokal (awal hari/minggu/bulan s.d. akhir hari ini) dalam ISO UTC string. */
export function getLocalDateRange(
  range: ReportRange,
  now: Date = new Date()
): { startIso: string; endIso: string; label: string } {
  const endLocal = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999
  );
  let startLocal = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  );
  let label = "Hari Ini";

  if (range === "weekly") {
    const dayOfWeek = now.getDay(); // 0 = Minggu
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    startLocal = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - diffToMonday,
      0,
      0,
      0,
      0
    );
    label = "Minggu Ini";
  } else if (range === "monthly") {
    startLocal = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    label = "Bulan Ini";
  }

  return {
    startIso: startLocal.toISOString(),
    endIso: endLocal.toISOString(),
    label,
  };
}
