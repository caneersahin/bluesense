import { NextResponse, type NextRequest } from "next/server";
import { consumePairCode } from "@/lib/gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/gateway/pair  { "code": "123456" }
 * Gateway uygulaması, panelden alınan 6 haneli kodla sunucu adresini ve tokenını alır.
 * Kod 10 dakika geçerli ve tek kullanımlık; 10 hatalı denemeden sonra 10 dk kilit.
 */
export async function POST(req: NextRequest) {
  let code = "";
  try {
    code = String(((await req.json()) as { code?: unknown }).code ?? "").trim();
  } catch {
    // boş gövde
  }
  const r = consumePairCode(code);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ url: r.url, token: r.token }, { headers: { "cache-control": "no-store" } });
}
