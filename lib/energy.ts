// Enerji tüketimi: Tuya'nın günlük istatistik servisi projede açık değil, bu yüzden tüketimi kendimiz
// hesaplıyoruz. Dakikalık tıkırtı 2 dakikada bir her prizin anlık gücünü (cur_power) okur; iki ölçüm
// arasındaki ortalama güç × geçen süre = enerji (kWh). Sonuç İstanbul gününe göre toplanır.
//
// Aynı okuma prizlerin sağlık durumunu da besler (çevrimiçi mi, açık mı, son hata).

import { kvGet, kvSet } from "./db";
import { listPlugs, type Plug } from "./plugs";
import { readSwitch } from "./tuya";
import { addDays, istanbulNow } from "./time";

export type PlugSnapshot = {
  ts: number;
  online: boolean;
  on: boolean | null;
  /** Anlık güç (W); ölçmeyen prizde null */
  watts: number | null;
  /** Prizin gördüğü şebeke voltajı (V) */
  volts: number | null;
  error?: string;
};

const SNAP = (id: string) => `bs:plug:snap:${id}`;
const PREV = (id: string) => `bs:energy:prev:${id}`;
const DAY = (id: string, date: string) => `bs:energy:day:${id}:${date}`;
const PRICE = "bs:energy:price";

/** İki ölçüm arası bundan uzunsa (sunucu kapalı kaldı vb.) aradaki süre sayılmaz. */
const MAX_GAP_MS = 10 * 60_000;
export const SAMPLE_EVERY_MIN = 2;

function num(raw: unknown, code: string): number | null {
  const v = (raw as { code: string; value: unknown }[] | undefined)?.find((s) => s.code === code)?.value;
  return typeof v === "number" ? v : null;
}

/** Bir prizi okur, anlık durumu kaydeder ve önceki ölçümle aradaki enerjiyi güne ekler. */
export async function samplePlug(p: Plug, now = Date.now()): Promise<PlugSnapshot> {
  let snap: PlugSnapshot;
  try {
    const st = await readSwitch(p.deviceId, p.switchCode);
    const pw = num(st.raw, "cur_power");
    const v = num(st.raw, "cur_voltage");
    snap = {
      ts: now,
      online: st.online,
      on: st.on,
      // Tuya ölçen prizlerde cur_power ve cur_voltage ondalık bir basamaklı (scale 1)
      watts: pw === null ? null : pw / 10,
      volts: v === null ? null : v / 10,
    };
  } catch (e) {
    snap = { ts: now, online: false, on: null, watts: null, volts: null, error: String((e as Error)?.message ?? e) };
  }
  kvSet(SNAP(p.id), snap);

  if (snap.online && snap.watts !== null) {
    const prev = kvGet<{ ts: number; w: number }>(PREV(p.id));
    if (prev && now > prev.ts && now - prev.ts <= MAX_GAP_MS) {
      const kwh = (((prev.w + snap.watts) / 2) * ((now - prev.ts) / 3_600_000)) / 1000;
      if (kwh > 0) {
        const key = DAY(p.id, istanbulNow(now).date);
        kvSet(key, (kvGet<number>(key) ?? 0) + kwh);
      }
    }
    kvSet(PREV(p.id), { ts: now, w: snap.watts });
  } else {
    // Ölçüm yoksa bir sonraki ölçümle arada boşluk kalsın (tahmin yürütme).
    kvSet(PREV(p.id), null);
  }
  return snap;
}

/** Dakikalık tıkırtıdan çağrılır: 2 dakikada bir bütün prizleri okur. */
export async function sampleAllIfDue(now = Date.now()): Promise<number> {
  const minute = Math.floor(now / 60_000);
  if (minute % SAMPLE_EVERY_MIN !== 0) return 0;
  const plugs = await listPlugs();
  await Promise.all(plugs.map((p) => samplePlug(p, now)));
  return plugs.length;
}

export function lastSnapshot(plugId: string): PlugSnapshot | null {
  return kvGet<PlugSnapshot>(SNAP(plugId));
}

export function dayKwh(plugId: string, date: string): number {
  return kvGet<number>(DAY(plugId, date)) ?? 0;
}

export type EnergySummary = {
  today: number;
  /** Son 7 gün, eskiden yeniye: { date, kwh } */
  week: { date: string; kwh: number }[];
  month: number;
};

export function energySummary(plugId: string, now = Date.now()): EnergySummary {
  const today = istanbulNow(now).date;
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return { date, kwh: dayKwh(plugId, date) };
  });
  const monthPrefix = today.slice(0, 8); // YYYY-MM-
  let month = 0;
  for (let d = 1; d <= 31; d++) {
    const date = `${monthPrefix}${String(d).padStart(2, "0")}`;
    if (date > today) break;
    month += dayKwh(plugId, date);
  }
  return { today: dayKwh(plugId, today), week, month };
}

/** Elektrik birim fiyatı (TL/kWh); girilmemişse null. */
export function energyPrice(): number | null {
  return kvGet<number>(PRICE);
}

export function setEnergyPrice(tlPerKwh: number | null): void {
  kvSet(PRICE, tlPerKwh);
}

export const kwhText = (k: number) =>
  (k < 10 ? k.toFixed(2) : k.toFixed(1)).replace(".", ",") + " kWh";
export const tlText = (t: number) => t.toFixed(t < 100 ? 2 : 0).replace(".", ",") + " TL";
