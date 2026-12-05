import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";

/**
 * İki ayrı sır kullanıyoruz:
 *  - INGEST_TOKEN: yalnızca gateway'in /api/ingest'e veri yazması için
 *  - API_TOKEN: NFC/Kestirmeler ve panelin okuma/kontrol uçları için
 * Token, "Authorization: Bearer <token>" başlığıyla VEYA ?token=<token>
 * sorgu parametresiyle gönderilebilir (Kestirmeler'de sorgu parametresi kolay).
 */
export function checkIngestToken(req: NextRequest): boolean {
  return verify(req, process.env.INGEST_TOKEN);
}

export function checkApiToken(req: NextRequest): boolean {
  return verify(req, process.env.API_TOKEN);
}

/**
 * Otomasyon saat tıkırtısı (kendi sunucumuzdaki zamanlayıcı) için ayrı sır.
 * Sırrın kendisi yalnızca sunucuda (/etc/bluesense/tick.env). Burada onun SHA-256
 * özeti durur (geri çevrilemez), böylece Vercel'e ortam değişkeni eklemek gerekmez.
 * AUTOMATION_TOKEN ortam değişkeni tanımlanırsa o geçerli olur.
 */
const AUTOMATION_TOKEN_SHA256 =
  "7b14ae958c594967198f1b1cb30b16745d7dcde22cf76785e6270664abd0bef3";

export function checkAutomationToken(req: NextRequest): boolean {
  if (process.env.AUTOMATION_TOKEN) return verify(req, process.env.AUTOMATION_TOKEN);
  const got = bearerOf(req);
  if (!got) return false;
  const digest = createHash("sha256").update(got).digest("hex");
  return timingSafeEqual(digest, AUTOMATION_TOKEN_SHA256);
}

function bearerOf(req: NextRequest): string | undefined {
  const header = req.headers.get("authorization");
  return header?.startsWith("Bearer ") ? header.slice(7) : undefined;
}

function verify(req: NextRequest, expected?: string): boolean {
  if (!expected) return false; // sır tanımlı değilse her şeyi reddet
  const header = req.headers.get("authorization");
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  const query = req.nextUrl.searchParams.get("token") ?? undefined;
  const got = bearer ?? query;
  return !!got && timingSafeEqual(got, expected);
}

/** Sabit zamanlı karşılaştırma (zamanlama saldırılarına karşı). */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}
