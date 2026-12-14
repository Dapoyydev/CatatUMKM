import { SCHEMA_SQL } from "@/db/schema";

const CURRENT_SCHEMA_VERSION = 2;
const SQLITE_HEADER = "SQLite format 3\0";
const REQUIRED_TABLES = [
  "products",
  "production_batches",
  "partners",
  "cash_ledger",
] as const;

const IDB_NAME = "catatumkm_storage";
const IDB_STORE = "sqlite";
const IDB_KEY = "catatumkm.db";

type SqlValue = number | string | Uint8Array | null;

interface SqlJsStatement {
  bind(values?: SqlValue[] | Record<string, SqlValue>): boolean;
  step(): boolean;
  getAsObject(): Record<string, SqlValue>;
  free(): boolean;
}

interface SqlJsDatabase {
  prepare(sql: string): SqlJsStatement;
  exec(sql: string): Array<{ columns: string[]; values: SqlValue[][] }>;
  getRowsModified(): number;
  export(): Uint8Array;
  close(): void;
}

export type SqlJsStatic = {
  Database: new (data?: ArrayLike<number> | Buffer | null) => SqlJsDatabase;
};

type InitSqlJsFn = (config?: {
  locateFile?: (file: string) => string;
  wasmBinary?: ArrayBuffer;
}) => Promise<SqlJsStatic>;

export interface StatementLike {
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
  run(...params: unknown[]): { lastInsertRowid: number; changes: number };
}

export interface DbLike {
  prepare(sql: string): StatementLike;
  exec(sql: string): void;
  close(): void;
}

let sqlJsStatic: SqlJsStatic | null = null;
let activeRawDb: SqlJsDatabase | null = null;
let activeDb: DbLike | null = null;
let initPromise: Promise<DbLike> | null = null;
let scriptLoadPromise: Promise<InitSqlJsFn> | null = null;
let persistQueue: Promise<void> = Promise.resolve();

function normalizeParams(params: unknown[]): SqlValue[] {
  return params.map((v) => {
    if (v === undefined || v === null) return null;
    if (typeof v === "boolean") return v ? 1 : 0;
    return v as SqlValue;
  });
}

function wrapSqlJsDb(rawDb: SqlJsDatabase): DbLike {
  return {
    prepare(sql: string): StatementLike {
      return {
        get(...params: unknown[]): Record<string, unknown> | undefined {
          const stmt = rawDb.prepare(sql);
          try {
            if (params.length > 0) {
              stmt.bind(normalizeParams(params));
            }
            if (!stmt.step()) {
              return undefined;
            }
            return stmt.getAsObject() as Record<string, unknown>;
          } finally {
            stmt.free();
          }
        },
        all(...params: unknown[]): Array<Record<string, unknown>> {
          const stmt = rawDb.prepare(sql);
          try {
            if (params.length > 0) {
              stmt.bind(normalizeParams(params));
            }
            const rows: Array<Record<string, unknown>> = [];
            while (stmt.step()) {
              rows.push(stmt.getAsObject() as Record<string, unknown>);
            }
            return rows;
          } finally {
            stmt.free();
          }
        },
        run(...params: unknown[]): { lastInsertRowid: number; changes: number } {
          const stmt = rawDb.prepare(sql);
          try {
            if (params.length > 0) {
              stmt.bind(normalizeParams(params));
            }
            stmt.step();
          } finally {
            stmt.free();
          }
          const changes = rawDb.getRowsModified();
          const rowIdRes = rawDb.exec("SELECT last_insert_rowid() AS id;");
          const rawId = rowIdRes[0]?.values[0]?.[0];
          const lastInsertRowid =
            typeof rawId === "number" ? rawId : Number(rawId ?? 0);
          return { lastInsertRowid, changes };
        },
      };
    },
    exec(sql: string): void {
      rawDb.exec(sql);
    },
    close(): void {
      rawDb.close();
    },
  };
}

function loadInitSqlJsInBrowser(): Promise<InitSqlJsFn> {
  const win = window as unknown as { initSqlJs?: InitSqlJsFn };
  if (typeof win.initSqlJs === "function") {
    return Promise.resolve(win.initSqlJs);
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<InitSqlJsFn>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-catatumkm-sqljs="1"]'
    );
    if (existing) {
      existing.addEventListener("load", () => {
        if (typeof win.initSqlJs === "function") {
          resolve(win.initSqlJs);
        } else {
          reject(new Error("initSqlJs tidak tersedia setelah memuat script."));
        }
      });
      existing.addEventListener("error", () =>
        reject(new Error("Gagal memuat /sql-wasm.js."))
      );
      return;
    }

    const script = document.createElement("script");
    script.src = "/sql-wasm.js";
    script.async = true;
    script.dataset.catatumkmSqljs = "1";
    script.onload = () => {
      if (typeof win.initSqlJs === "function") {
        resolve(win.initSqlJs);
      } else {
        reject(new Error("initSqlJs tidak ditemukan pada window."));
      }
    };
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error("Gagal memuat engine SQLite (/sql-wasm.js)."));
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

async function loadSqlJsStatic(): Promise<SqlJsStatic> {
  if (sqlJsStatic) {
    return sqlJsStatic;
  }

  if (typeof window !== "undefined") {
    const initSqlJs = await loadInitSqlJsInBrowser();
    const wasmRes = await fetch("/sql-wasm.wasm");
    if (!wasmRes.ok) {
      throw new Error(`Gagal memuat /sql-wasm.wasm (status ${wasmRes.status}).`);
    }
    const wasmBinary = await wasmRes.arrayBuffer();
    sqlJsStatic = await initSqlJs({
      wasmBinary,
      locateFile: (file: string) => `/${file}`,
    });
    return sqlJsStatic;
  }

  // Jalur pengujian non-browser (jika test menyuntikkan globalThis.initSqlJs)
  const globalInit = (globalThis as unknown as { initSqlJs?: InitSqlJsFn })
    .initSqlJs;
  if (typeof globalInit === "function") {
    sqlJsStatic = await globalInit();
    return sqlJsStatic;
  }

  throw new Error(
    "Database lokal browser belum siap (environment non-browser tanpa initSqlJs)."
  );
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("Gagal membuka penyimpanan lokal IndexedDB."));
  });
}

async function readIdbBytes(): Promise<Uint8Array | null> {
  if (typeof indexedDB === "undefined") {
    return null;
  }
  const idb = await openIdb();
  try {
    return await new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (val instanceof Uint8Array) {
          resolve(val);
        } else if (val instanceof ArrayBuffer) {
          resolve(new Uint8Array(val));
        } else {
          resolve(null);
        }
      };
      req.onerror = () =>
        reject(req.error ?? new Error("Gagal membaca database dari IndexedDB."));
    });
  } finally {
    idb.close();
  }
}

async function writeIdbBytes(bytes: Uint8Array): Promise<void> {
  if (typeof indexedDB === "undefined") {
    return;
  }
  const idb = await openIdb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      store.put(bytes, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Gagal menyimpan database ke IndexedDB."));
    });
  } finally {
    idb.close();
  }
}

function runMigrations(db: DbLike): boolean {
  const versionRow = db.prepare("PRAGMA user_version;").get() as
    | { user_version: number }
    | undefined;
  const currentVersion = Number(versionRow?.user_version ?? 0);
  if (currentVersion >= CURRENT_SCHEMA_VERSION) {
    return false;
  }
  if (currentVersion < 1) {
    db.exec(SCHEMA_SQL);
  }
  if (currentVersion < 2) {
    db.prepare(
      `UPDATE products SET harga_jual_default = 1000 WHERE nama_item = 'Tahu Bakso' AND harga_jual_default = 2000`
    ).run();
  }
  db.exec(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
  return true;
}

function seedDefaultProducts(db: DbLike): boolean {
  const countRow = db
    .prepare("SELECT COUNT(*) AS count FROM products")
    .get() as { count: number } | undefined;
  if ((countRow?.count ?? 0) > 0) {
    return false;
  }

  const insert = db.prepare(
    `INSERT INTO products (nama_item, harga_jual_default, batas_simpan_jam, is_active)
     VALUES (?, ?, ?, 1)`
  );
  insert.run("Sempol Ayam", 1000, 72);
  insert.run("Tahu Bakso", 1000, 72);
  insert.run("Pentol Bakso", 1000, 72);
  return true;
}

/** Memastikan SQLite WASM & database lokal di IndexedDB siap dipakai secara sinkron. */
export async function ensureDbReady(): Promise<DbLike> {
  if (activeDb) {
    return activeDb;
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const SQL = await loadSqlJsStatic();
    const savedBytes = await readIdbBytes();
    const rawDb =
      savedBytes && savedBytes.byteLength > 0
        ? new SQL.Database(savedBytes)
        : new SQL.Database();

    const wrapped = wrapSqlJsDb(rawDb);
    wrapped.exec("PRAGMA foreign_keys = ON;");
    const migrated = runMigrations(wrapped);
    const seeded = seedDefaultProducts(wrapped);

    activeRawDb = rawDb;
    activeDb = wrapped;

    if (!savedBytes || migrated || seeded) {
      await persistDb();
    }

    return wrapped;
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

/** Mengembalikan koneksi SQLite lokal aktif (wajib dipanggil setelah ensureDbReady). */
export function getDb(): DbLike {
  if (!activeDb) {
    throw new Error(
      "Database lokal belum diinisialisasi. Panggil ensureDbReady() terlebih dahulu."
    );
  }
  return activeDb;
}

/** Menjalankan callback dalam SQLite atomic transaction (BEGIN IMMEDIATE ... COMMIT / ROLLBACK). */
export function withTransaction<T>(db: DbLike, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn();
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // Abaikan jika rollback gagal karena koneksi tertutup
    }
    throw err;
  }
}

/** Menyimpan snapshot database SQLite aktif ke IndexedDB secara berurutan. */
export function persistDb(): Promise<void> {
  if (!activeRawDb) {
    return Promise.resolve();
  }
  const bytes = activeRawDb.export();
  persistQueue = persistQueue
    .catch(() => undefined)
    .then(() => writeIdbBytes(bytes));
  return persistQueue;
}

/** Mengekspor salinan utuh file SQLite (.db) sebagai Uint8Array. */
export function backupDbToBytes(): Uint8Array {
  if (!activeRawDb) {
    throw new Error("Database lokal belum siap untuk dibackup.");
  }
  return activeRawDb.export();
}

/** Memvalidasi dan memulihkan file database .db ke penyimpanan lokal perangkat. */
export async function restoreDbFromBytes(bytes: Uint8Array): Promise<void> {
  if (bytes.byteLength < 100) {
    throw new Error("File database tidak valid atau terlalu kecil.");
  }

  const header = new TextDecoder("ascii").decode(bytes.subarray(0, 16));
  if (header !== SQLITE_HEADER) {
    throw new Error("Format file bukan database SQLite (.db) yang sah.");
  }

  const SQL = await loadSqlJsStatic();
  const checkRaw = new SQL.Database(bytes);
  try {
    const checkDb = wrapSqlJsDb(checkRaw);
    const integrity = checkDb.prepare("PRAGMA integrity_check;").get() as
      | { integrity_check: string }
      | undefined;
    if (integrity?.integrity_check !== "ok") {
      throw new Error("File database gagal pemeriksaan integritas.");
    }

    const tableRows = checkDb
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`
      )
      .all() as Array<{ name: string }>;
    const tableNames = new Set(tableRows.map((r) => String(r.name)));
    for (const req of REQUIRED_TABLES) {
      if (!tableNames.has(req)) {
        throw new Error(
          `File database tidak memiliki tabel wajib CatatUMKM (${req}).`
        );
      }
    }
  } finally {
    checkRaw.close();
  }

  const nextRaw = new SQL.Database(bytes);
  const nextDb = wrapSqlJsDb(nextRaw);
  nextDb.exec("PRAGMA foreign_keys = ON;");
  runMigrations(nextDb);

  if (activeRawDb) {
    try {
      activeRawDb.close();
    } catch {
      // Abaikan jika koneksi lama sudah tertutup
    }
  }

  activeRawDb = nextRaw;
  activeDb = nextDb;
  initPromise = Promise.resolve(nextDb);

  await persistDb();
}

/** Mereset state singleton database (khusus pengujian otomatis). */
export function resetDbForTesting(): void {
  if (activeRawDb) {
    try {
      activeRawDb.close();
    } catch {
      // Abaikan jika sudah tertutup
    }
  }
  activeRawDb = null;
  activeDb = null;
  initPromise = null;
}
