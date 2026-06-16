// Panel erişim kapısı — tek paylaşılan parola (PANEL_PASSWORD).
// API uçları (/api/*) buna tabi DEĞİL; onlar kendi token'larıyla korunur.

export const SESSION_COOKIE = "bs_session";

/** Panel parolası tanımlı mı? Tanımlı değilse kapı yoktur (panel açıktır). */
export function panelProtected(): boolean {
  return Boolean(process.env.PANEL_PASSWORD);
}

/**
 * Cookie'de tutulacak oturum jetonu: parolanın SHA-256'sı (parolanın kendisi
 * cookie'ye yazılmaz). Hem middleware (edge) hem server action aynı değeri üretir.
 */
export async function expectedToken(): Promise<string | null> {
  const pw = process.env.PANEL_PASSWORD;
  if (!pw) return null;
  const data = new TextEncoder().encode(`bluesense-session:${pw}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Girilen parolayı sabit zamanlı karşılaştırır. */
export function verifyPassword(input: string): boolean {
  const pw = process.env.PANEL_PASSWORD;
  if (!pw) return false;
  return timingSafeEqual(input, pw);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}
