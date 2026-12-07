// Android gateway (sensör toplayan eski telefon) ile ilgili sunucu tarafı:
// eşleştirme kodu, son temas zamanı, uygulama sürüm bilgisi.

import { randomInt } from "node:crypto";
import { kvDel, kvGet, kvIncr, kvSet } from "./db";

const PAIR = (code: string) => `bs:gw:pair:${code}`;
const PAIR_FAILS = "bs:gw:pair:fails";
const LAST = "bs:gw:last";
const PAIR_TTL_SEC = 10 * 60;

export const PUBLIC_URL = (process.env.PUBLIC_URL || "https://bluesense.canersahin.com").replace(/\/$/, "");
/**
 * APK kendi sunucumuzdan, http üzerinden verilir: Android 6 Let's Encrypt sertifikalarını (bizim ve GitHub'ın
 * dosya sunucusunun) tanımaz. Kopyayı sunucudaki bluesense-apk-sync.timer GitHub'dan güncel tutar.
 */
export const APK_URL = PUBLIC_URL.replace(/^https:/, "http:") + "/apk";
const VERSION_URL = "https://github.com/caneersahin/bluesense/releases/download/gateway-latest/gateway-version.json";

/** Panelde gösterilecek 6 haneli, 10 dakika geçerli, tek kullanımlık kod. */
export function createPairCode(): { code: string; expiresAt: number } {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  kvSet(PAIR(code), true, { exSec: PAIR_TTL_SEC });
  return { code, expiresAt: Date.now() + PAIR_TTL_SEC * 1000 };
}

export type PairResult = { ok: true; url: string; token: string } | { ok: false; status: number; error: string };

/** Telefondan gelen kodu doğrular; doğruysa gateway'in sunucu adresi ve tokenını verir. */
export function consumePairCode(code: string): PairResult {
  if ((kvGet<number>(PAIR_FAILS) ?? 0) >= 10) {
    return { ok: false, status: 429, error: "Çok fazla hatalı deneme, 10 dakika sonra tekrar deneyin" };
  }
  if (!/^\d{6}$/.test(code) || !kvGet<boolean>(PAIR(code))) {
    kvIncr(PAIR_FAILS, 600);
    return { ok: false, status: 400, error: "Kod geçersiz ya da süresi dolmuş. Panelden yeni kod alın." };
  }
  kvDel(PAIR(code));
  const token = process.env.INGEST_TOKEN;
  if (!token) return { ok: false, status: 503, error: "Sunucuda INGEST_TOKEN tanımlı değil" };
  return { ok: true, url: PUBLIC_URL, token };
}

export type GatewayContact = { ts: number; count: number; agent: string };

export function noteGatewayContact(count: number, agent: string): void {
  kvSet(LAST, { ts: Date.now(), count, agent: agent.slice(0, 80) } satisfies GatewayContact);
}

export function lastGatewayContact(): GatewayContact | null {
  return kvGet<GatewayContact>(LAST);
}

export type GatewayVersion = { versionCode: number; versionName: string; apkUrl: string; builtAt?: string };

let cache: { at: number; v: GatewayVersion | null } | null = null;

/** GitHub'daki son derlemenin sürümü (10 dk önbellek). */
export async function latestGatewayVersion(): Promise<GatewayVersion | null> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.v;
  let v: GatewayVersion | null = null;
  try {
    const res = await fetch(VERSION_URL, { redirect: "follow", signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const j = (await res.json()) as { versionCode?: number; versionName?: string; builtAt?: string };
      if (typeof j.versionCode === "number") {
        v = { versionCode: j.versionCode, versionName: j.versionName ?? String(j.versionCode), apkUrl: APK_URL, builtAt: j.builtAt };
      }
    }
  } catch {
    v = cache?.v ?? null;
  }
  cache = { at: Date.now(), v };
  return v;
}
