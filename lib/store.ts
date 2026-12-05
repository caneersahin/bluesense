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
  rssi: r.rssi ?? undefined,
  ts: r.ts,
});

/** Bir ölçümü kaydeder ve 30 günden eski geçmişi budar. */
export async function saveReading(r: SensorReading): Promise<void> {
  insertReading(
    { id: r.id, ts: r.ts, temp: r.temp, humidity: r.humidity, battery: r.battery ?? null, rssi: r.rssi ?? null },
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
