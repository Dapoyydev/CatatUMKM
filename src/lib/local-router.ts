import {
  backupDbToBytes,
  ensureDbReady,
  persistDb,
  restoreDbFromBytes,
} from "@/db";
import {
  AppError,
  buildReportCsv,
  createPartner,
  createProduct,
  createProductionBatch,
  createSale,
  discardBatchWaste,
  distributeStockToPartner,
  getConsolidatedReport,
  getDashboardSummary,
  listBatches,
  listPartners,
  listProducts,
  listRecentOpex,
  payTempoSettlement,
  recordOpex,
  settlePartner,
  undoSale,
  updatePartner,
  updateProduct,
} from "@/db/services";
import type { ReportRange } from "@/types";

function parsePositiveId(raw: string, label = "ID"): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(`${label} tidak valid.`, 400);
  }
  return num;
}

function parseJsonBody(init?: RequestInit): Record<string, unknown> {
  if (typeof init?.body !== "string" || !init.body.trim()) {
    return {};
  }
  return JSON.parse(init.body) as Record<string, unknown>;
}

/** Menjalankan endpoint logika bisnis secara lokal di browser/APK (SQLite WASM + IndexedDB). */
export async function dispatchLocalApi<T>(
  url: string,
  init?: RequestInit
): Promise<T> {
  const db = await ensureDbReady();
  const parsed = new URL(url, "http://localhost");
  const pathname = parsed.pathname;
  const search = parsed.searchParams;
  const method = (init?.method ?? "GET").toUpperCase();
  const body = method === "GET" ? {} : parseJsonBody(init);

  let result: unknown;

  if (pathname === "/api/dashboard" && method === "GET") {
    result = getDashboardSummary();
  } else if (pathname === "/api/products" && method === "GET") {
    result = listProducts(search.get("all") === "1");
  } else if (pathname === "/api/products" && method === "POST") {
    result = createProduct(
      body as Parameters<typeof createProduct>[0]
    );
  } else if (pathname === "/api/batches" && method === "GET") {
    const filter = search.get("status") === "ACTIVE" ? "ACTIVE" : "ALL";
    result = listBatches(filter);
  } else if (pathname === "/api/batches" && method === "POST") {
    result = createProductionBatch(
      body as Parameters<typeof createProductionBatch>[0]
    );
  } else if (pathname === "/api/opex" && method === "GET") {
    result = listRecentOpex();
  } else if (pathname === "/api/opex" && method === "POST") {
    result = recordOpex(
      body.nominal as number,
      body.catatan as string
    );
  } else if (pathname === "/api/sales" && method === "POST") {
    result = createSale(body as Parameters<typeof createSale>[0]);
  } else if (pathname === "/api/partners" && method === "GET") {
    result = listPartners(search.get("all") === "1");
  } else if (pathname === "/api/partners" && method === "POST") {
    result = createPartner(
      body as Parameters<typeof createPartner>[0]
    );
  } else if (pathname === "/api/reports" && method === "GET") {
    const raw = search.get("range");
    const range: ReportRange =
      raw === "weekly" || raw === "monthly" ? raw : "daily";
    result = getConsolidatedReport(range);
  } else if (pathname === "/api/health" && method === "GET") {
    const tableRows = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
      )
      .all() as Array<{ name: string }>;
    const versionRow = db.prepare("PRAGMA user_version;").get() as
      | { user_version: number }
      | undefined;
    const productCount = db
      .prepare("SELECT COUNT(*) AS count FROM products")
      .get() as { count: number } | undefined;
    result = {
      app: "CatatUMKM",
      schemaVersion: Number(versionRow?.user_version ?? 0),
      tables: tableRows.map((row) => String(row.name)),
      productCount: Number(productCount?.count ?? 0),
    };
  } else {
    const productMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
    const batchWasteMatch = pathname.match(/^\/api\/batches\/([^/]+)\/waste$/);
    const saleUndoMatch = pathname.match(/^\/api\/sales\/([^/]+)\/undo$/);
    const partnerMatch = pathname.match(/^\/api\/partners\/([^/]+)$/);
    const partnerDistMatch = pathname.match(
      /^\/api\/partners\/([^/]+)\/distribute$/
    );
    const partnerSettleMatch = pathname.match(
      /^\/api\/partners\/([^/]+)\/settle$/
    );
    const settlementPayMatch = pathname.match(
      /^\/api\/settlements\/([^/]+)\/pay$/
    );

    if (productMatch && method === "PATCH") {
      const productId = parsePositiveId(productMatch[1], "Product ID");
      result = updateProduct(
        productId,
        body as Parameters<typeof updateProduct>[1]
      );
    } else if (batchWasteMatch && method === "POST") {
      const batchId = parsePositiveId(batchWasteMatch[1], "Batch ID");
      result = discardBatchWaste(
        batchId,
        body.qty_basi as number,
        body.catatan as string | undefined
      );
    } else if (saleUndoMatch && method === "POST") {
      const trxId = parsePositiveId(saleUndoMatch[1], "Transaction ID");
      result = undoSale(trxId);
    } else if (partnerMatch && method === "PATCH") {
      const partnerId = parsePositiveId(partnerMatch[1], "Partner ID");
      result = updatePartner(
        partnerId,
        body as Parameters<typeof updatePartner>[1]
      );
    } else if (partnerDistMatch && method === "POST") {
      const partnerId = parsePositiveId(partnerDistMatch[1], "Partner ID");
      result = distributeStockToPartner(
        partnerId,
        body as Parameters<typeof distributeStockToPartner>[1]
      );
    } else if (partnerSettleMatch && method === "POST") {
      const partnerId = parsePositiveId(partnerSettleMatch[1], "Partner ID");
      result = settlePartner(
        partnerId,
        body as Parameters<typeof settlePartner>[1]
      );
    } else if (settlementPayMatch && method === "POST") {
      const settlementId = parsePositiveId(
        settlementPayMatch[1],
        "Settlement ID"
      );
      result = payTempoSettlement(
        settlementId,
        body?.nominal as number | undefined
      );
    } else {
      throw new AppError(`Endpoint lokal tidak ditemukan: ${method} ${pathname}`, 404);
    }
  }

  if (method !== "GET") {
    await persistDb();
  }

  return result as T;
}

export async function exportReportCsv(
  range: ReportRange
): Promise<{ filename: string; content: string }> {
  await ensureDbReady();
  const content = buildReportCsv(range);
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    filename: `catatumkm-laporan-${range}-${stamp}.csv`,
    content,
  };
}

export async function exportBackupDb(): Promise<{
  filename: string;
  bytes: Uint8Array;
}> {
  await ensureDbReady();
  const bytes = backupDbToBytes();
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    filename: `catatumkm-backup-${stamp}.db`,
    bytes,
  };
}

export async function restoreBackupDb(bytes: Uint8Array): Promise<void> {
  await ensureDbReady();
  await restoreDbFromBytes(bytes);
}
