import { NextResponse, type NextRequest } from "next/server";
import { checkIngestToken } from "@/lib/auth";
import { kvSet } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/gateway/diag?token=<INGEST_TOKEN> — gateway'in tanı raporu (yakındaki Bluetooth cihazları,
 * ham yayın verisi). Sorun giderme için son rapor saklanır (bs:gw:diag), kişisel veri yok.
 */
export async function POST(req: NextRequest) {
  if (!checkIngestToken(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const text = JSON.stringify(body);
  if (text.length > 64_000) return NextResponse.json({ error: "too large" }, { status: 413 });
  kvSet("bs:gw:diag", { ts: Date.now(), report: body });
  return NextResponse.json({ ok: true });
}
