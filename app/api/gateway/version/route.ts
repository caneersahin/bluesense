import { NextResponse } from "next/server";
import { latestGatewayVersion } from "@/lib/gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/gateway/version — gateway uygulamasının son sürümü (uygulama güncelleme kontrolü). */
export async function GET() {
  const v = await latestGatewayVersion();
  if (!v) return NextResponse.json({ error: "sürüm bilgisi alınamadı" }, { status: 503 });
  return NextResponse.json(v);
}
