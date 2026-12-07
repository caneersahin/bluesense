// BlueSense veri deposu: kendi sunucumuzdaki tek SQLite dosyası (node:sqlite, ek paket yok).
// Yol: BLUESENSE_DB (sunucuda /var/lib/bluesense/bluesense.db). Tek Node süreci yazar.
//
// İki tablo:
//  - kv: küçük ayar/durum kayıtları (JSON). İsteğe bağlı son kullanma (expires, ms).
//  - readings: sensör ölçümleri (30 günden eskisi budanır).

import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

let _db: DatabaseSync | null = null;

export function db(): DatabaseSync {
  if (_db) return _db;
  const file = process.env.BLUESENSE_DB || "./data/bluesense.db";
  mkdirSync(dirname(file), { recursive: true });
  const d = new DatabaseSync(file);
  d.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS kv (
      key     TEXT PRIMARY KEY,
      value   TEXT NOT NULL,
      expires INTEGER
    );
    CREATE TABLE IF NOT EXISTS readings (
      id       TEXT    NOT NULL,
      ts       INTEGER NOT NULL,
      temp     REAL    NOT NULL,
      humidity REAL    NOT NULL,
      battery  REAL,
      voltage  REAL,
      rssi     REAL,
      PRIMARY KEY (id, ts)
    );
  `);
  // Eski veritabanlarına voltaj sütunu ekle (2026-12-07).
  const cols = (d.prepare("PRAGMA table_info(readings)").all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("voltage")) d.exec("ALTER TABLE readings ADD COLUMN voltage REAL");
  _db = d;
  return d;
}

const now = () => Date.now();

// ---------- kv ----------

export function kvGet<T>(key: string): T | null {
  const row = db()
    .prepare("SELECT value, expires FROM kv WHERE key = ?")
    .get(key) as { value: string; expires: number | null } | undefined;
  if (!row) return null;
  if (row.expires !== null && row.expires <= now()) {
    db().prepare("DELETE FROM kv WHERE key = ?").run(key);
    return null;
  }
  return JSON.parse(row.value) as T;
}

/**
 * Yazar. nx: yalnızca kayıt yoksa (veya süresi dolmuşsa) yazar ve true döner; varsa false.
 * exSec: saniye cinsinden son kullanma.
 */
export function kvSet(key: string, value: unknown, opts: { nx?: boolean; exSec?: number } = {}): boolean {
  const expires = opts.exSec ? now() + opts.exSec * 1000 : null;
  const json = JSON.stringify(value);
  if (opts.nx) {
    const d = db();
    d.exec("BEGIN IMMEDIATE");
    try {
      const cur = d.prepare("SELECT expires FROM kv WHERE key = ?").get(key) as
        | { expires: number | null }
        | undefined;
      if (cur && (cur.expires === null || cur.expires > now())) {
        d.exec("COMMIT");
        return false;
      }
      d.prepare("INSERT OR REPLACE INTO kv (key, value, expires) VALUES (?, ?, ?)").run(key, json, expires);
      d.exec("COMMIT");
      return true;
    } catch (e) {
      d.exec("ROLLBACK");
      throw e;
    }
  }
  db().prepare("INSERT OR REPLACE INTO kv (key, value, expires) VALUES (?, ?, ?)").run(key, json, expires);
  return true;
}

export function kvDel(key: string): void {
  db().prepare("DELETE FROM kv WHERE key = ?").run(key);
}

/** Sayacı 1 artırır; yeni değeri döndürür. Süre verilirse ilk oluşturmada uygulanır. */
export function kvIncr(key: string, exSec?: number): number {
  const cur = kvGet<number>(key) ?? 0;
  const row = db().prepare("SELECT expires FROM kv WHERE key = ?").get(key) as
    | { expires: number | null }
    | undefined;
  const expires = row?.expires ?? (exSec ? now() + exSec * 1000 : null);
  db()
    .prepare("INSERT OR REPLACE INTO kv (key, value, expires) VALUES (?, ?, ?)")
    .run(key, JSON.stringify(cur + 1), expires);
  return cur + 1;
}

/** Listenin başına ekler ve en fazla `max` öğe tutar (en yeni önde). */
export function kvPushCapped<T>(key: string, item: T, max: number): void {
  const list = kvGet<T[]>(key) ?? [];
  list.unshift(item);
  kvSet(key, list.slice(0, max));
}

// ---------- sensör ölçümleri ----------

export type ReadingRow = {
  id: string;
  ts: number;
  temp: number;
  humidity: number;
  battery: number | null;
  voltage: number | null;
  rssi: number | null;
};

export function insertReading(r: ReadingRow, retentionMs: number): void {
  const d = db();
  d.prepare(
    "INSERT OR REPLACE INTO readings (id, ts, temp, humidity, battery, voltage, rssi) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(r.id, r.ts, r.temp, r.humidity, r.battery, r.voltage, r.rssi);
  d.prepare("DELETE FROM readings WHERE ts < ?").run(now() - retentionMs);
}

export function latestReading(id: string): ReadingRow | null {
  return (
    (db().prepare("SELECT * FROM readings WHERE id = ? ORDER BY ts DESC LIMIT 1").get(id) as
      | ReadingRow
      | undefined) ?? null
  );
}

export function readingsSince(id: string, sinceMs: number): ReadingRow[] {
  return db()
    .prepare("SELECT * FROM readings WHERE id = ? AND ts >= ? ORDER BY ts ASC")
    .all(id, sinceMs) as ReadingRow[];
}

export function sensorIds(): string[] {
  return (db().prepare("SELECT DISTINCT id FROM readings").all() as { id: string }[]).map((r) => r.id);
}
