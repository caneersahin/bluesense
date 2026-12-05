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

/** Otomasyon saat tıkırtısı (kendi sunucumuzdaki zamanlayıcı) için ayrı sır. */
export function checkAutomationToken(req: NextRequest): boolean {
  return verify(req, process.env.AUTOMATION_TOKEN);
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
