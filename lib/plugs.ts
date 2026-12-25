// Priz listesi: birden fazla Tuya prizi. Redis'te tutulur, panelden eklenir.
// Liste boşsa ve eski kurulumdaki TUYA_DEVICE_ID tanımlıysa o priz varsayılan olarak görünür.

import { kvGet, kvSet } from "./db";
import { readSwitch, writeSwitch } from "./tuya";
import type { PlugState } from "./types";

export type Plug = {
  /** Kısa, URL'de kullanılabilir kimlik (ör. "priz", "salon") */
  id: string;
  /** Görünen ad */
  name: string;
  /** Tuya cihaz kimliği */
  deviceId: string;
  /** Aç/kapat fonksiyon kodu (çoğunda "switch_1") */
  switchCode: string;
};

const KEY = "bs:plugs";
export const DEFAULT_PLUG_ID = "priz";

function envPlug(): Plug | null {
  const deviceId = process.env.TUYA_DEVICE_ID;
  if (!deviceId) return null;
  return {
    id: DEFAULT_PLUG_ID,
    name: "Akıllı Priz",
    deviceId,
    switchCode: process.env.TUYA_SWITCH_CODE || "switch_1",
  };
}

export async function listPlugs(): Promise<Plug[]> {
  // Kayıt hiç yoksa (null) env'deki eski prize düşülür; boş liste ise bilerek boşaltılmıştır.
  try {
    const stored = kvGet<Plug[]>(KEY);
    if (stored) return stored;
  } catch {
    // Veri deposu açılamıyorsa en azından env'deki priz elle kontrol edilebilsin.
  }
  const p = envPlug();
  return p ? [p] : [];
}

export async function getPlug(id?: string | null): Promise<Plug | null> {
  const plugs = await listPlugs();
  if (!id) return plugs[0] ?? null;
  return plugs.find((p) => p.id === id) ?? null;
}

export async function savePlugs(plugs: Plug[]): Promise<void> {
  kvSet(KEY, plugs);
}

/** Türkçe karakterli addan sade kimlik üretir ("Çalışma Odası" → "calisma-odasi"). */
export function slugify(name: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };
  return (
    name
      .toLocaleLowerCase("tr")
      .replace(/[çğıöşü]/g, (c) => map[c] ?? c)
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "priz"
  );
}

// ---------- son bilinen durum ----------
// Tuya'nın ücretsiz kotası aylık istek sayısıyla sınırlı: prizler SÜREKLİ OKUNMAZ. Yalnızca panel
// açılınca ve komut/otomasyon çalışınca okunur; ekranlar burada saklanan son durumu gösterir.

export type PlugSnapshot = {
  ts: number;
  online: boolean;
  on: boolean | null;
  error?: string;
};

const SNAP = (id: string) => `bs:plug:snap:${id}`;
/** Panel art arda açılırsa aynı priz bu süreden sık okunmaz. */
const MIN_READ_GAP_MS = 60_000;

export function lastSnapshot(plugId: string): PlugSnapshot | null {
  try {
    return kvGet<PlugSnapshot>(SNAP(plugId));
  } catch {
    return null;
  }
}

function saveSnapshot(plugId: string, s: PlugSnapshot): void {
  try {
    kvSet(SNAP(plugId), s);
  } catch {
    // Kayıt yazılamasa da priz kontrolü çalışsın.
  }
}

/** Prizi Tuya'dan okur (2 istek harcar) ve sonucu son bilinen durum olarak saklar. */
export async function plugState(p: Plug): Promise<PlugState> {
  try {
    const st = await readSwitch(p.deviceId, p.switchCode);
    saveSnapshot(p.id, { ts: st.ts, online: st.online, on: st.on });
    return st;
  } catch (e) {
    saveSnapshot(p.id, { ts: Date.now(), online: false, on: null, error: String((e as Error)?.message ?? e) });
    throw e;
  }
}

/** Panel açılınca: son okuması eskimiş prizleri bir kez okur. Hatalar kayıtta saklanır. */
export async function refreshPlugs(now = Date.now()): Promise<number> {
  const due = (await listPlugs()).filter((p) => now - (lastSnapshot(p.id)?.ts ?? 0) >= MIN_READ_GAP_MS);
  await Promise.allSettled(due.map((p) => plugState(p)));
  return due.length;
}

/** Basit kesin komut (panel/NFC): doğrulama beklemeden "açık olsun" / "kapalı olsun". */
export async function setPlugTo(p: Plug, on: boolean): Promise<void> {
  await writeSwitch(p.deviceId, p.switchCode, on);
  const prev = lastSnapshot(p.id);
  saveSnapshot(p.id, { ts: Date.now(), online: prev && !prev.error ? prev.online : true, on });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type EnsureResult =
  | { status: "already"; detail: string }
  | { status: "done"; detail: string }
  | { status: "failed"; detail: string };

/**
 * Prizi İSTENEN duruma getirir ve doğrular:
 *  1. Önce durumu okur. Zaten istenen durumdaysa hiçbir komut göndermez.
 *  2. Değilse kesin komut gönderir (asla "tersine çevir" değil).
 *  3. Birkaç saniye sonra tekrar okur; tutmadıysa komutu yineler (en fazla 3 kez).
 */
export async function ensurePlug(p: Plug, on: boolean): Promise<EnsureResult> {
  const want = on ? "açık" : "kapalı";
  let before: PlugState | null = null;
  try {
    before = await plugState(p);
  } catch (e) {
    // Durum okunamadı: kesin komut yine de güvenli, göndermeyi deneriz.
    before = null;
    void e;
  }
  if (before && !before.online) {
    return { status: "failed", detail: "Priz çevrimdışı, komut gönderilemedi" };
  }
  if (before && before.on === on) {
    return {
      status: "already",
      detail: `${on ? "Zaten açıktı" : "Zaten kapalıydı"}, komut gönderilmedi`,
    };
  }

  let lastError = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await writeSwitch(p.deviceId, p.switchCode, on);
    } catch (e) {
      lastError = String((e as Error)?.message ?? e);
    }
    await sleep(attempt === 1 ? 2500 : 4000);
    try {
      const after = await plugState(p);
      if (after.on === on) {
        return {
          status: "done",
          detail: attempt === 1 ? `${cap(want)} duruma getirildi` : `${cap(want)} duruma getirildi (${attempt}. denemede)`,
        };
      }
    } catch (e) {
      lastError = String((e as Error)?.message ?? e);
    }
  }
  return {
    status: "failed",
    detail: `3 denemede ${want} duruma getirilemedi${lastError ? ` (${lastError})` : ""}`,
  };
}

const cap = (s: string) => s.charAt(0).toLocaleUpperCase("tr") + s.slice(1);
