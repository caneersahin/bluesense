// Sensör ölçümleri için depo arayüzü (kendi sunucumuzdaki SQLite; bkz. lib/db.ts).

import { RETENTION_MS, roomName } from "./config";
import { db, insertReading, latestReading, readingsSince, sensorIds, type ReadingRow } from "./db";
import type { SensorReading } from "./types";

/** Veri deposu açılabiliyor mu? (Panelin "yapılandırılmadı" uyarısı için.) */
export function storeReady(): boolean {
  try {
    db();
    return true;
  } catch {
    return false;
  }
}

const toReading = (r: ReadingRow): SensorReading => ({
  id: r.id,
  name: roomName(r.id),
  temp: r.temp,
  humidity: r.humidity,
  battery: r.battery ?? undefined,
  voltage: r.voltage ?? undefined,
  rssi: r.rssi ?? undefined,
  ts: r.ts,
});

/** Bir ölçümü kaydeder ve 30 günden eski geçmişi budar. */
export async function saveReading(r: SensorReading): Promise<void> {
  insertReading(
    { id: r.id, ts: r.ts, temp: r.temp, humidity: r.humidity, battery: r.battery ?? null, voltage: r.voltage ?? null, rssi: r.rssi ?? null },
    RETENTION_MS,
  );
}

export async function getLatest(id: string): Promise<SensorReading | null> {
  const r = latestReading(id);
  return r ? toReading(r) : null;
}

export async function getHistory(id: string, sinceMs: number): Promise<SensorReading[]> {
  return readingsSince(id, sinceMs).map(toReading);
}

export async function listSensorIds(): Promise<string[]> {
  return sensorIds();
}

/** Pil voltajına göre durum (CR2032). Yüzde aylarca %100 kalıp sonra hızla düştüğü için voltaj esas alınır. */
export function batteryHealth(mv?: number): { label: string; tone: "ok" | "warn" | "bad" } | null {
  if (typeof mv !== "number" || !Number.isFinite(mv) || mv <= 0) return null;
  if (mv >= 3100) return { label: "yeni", tone: "ok" };
  if (mv >= 2900) return { label: "iyi", tone: "ok" };
  if (mv >= 2700) return { label: "azalıyor", tone: "warn" };
  return { label: "değiştir", tone: "bad" };
}

/** "3,01 V" */
export const voltText = (mv: number) => (mv / 1000).toFixed(2).replace(".", ",") + " V";
