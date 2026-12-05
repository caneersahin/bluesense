import { NextResponse, type NextRequest } from "next/server";
import { checkApiToken } from "@/lib/auth";
import { getLatest, getHistory, listSensorIds } from "@/lib/store";
import { SENSOR_ROOMS, roomName } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/sensors?token=...&hours=24
 * Tüm sensörlerin son değerini döndürür. hours verilirse o kadar saatlik
 * geçmişi de ekler. NFC/Kestirmeler ve harici tüketiciler içindir.
 */
export async function GET(req: NextRequest) {
  if (!checkApiToken(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const hoursParam = parseInt(req.nextUrl.searchParams.get("hours") || "0", 10);
  const hours = Math.min(Math.max(Number.isFinite(hoursParam) ? hoursParam : 0, 0), 24 * 30);

  // Yapılandırılmış odalar + şimdiye dek veri görülmüş sensörlerin birleşimi
  const ids = Array.from(
    new Set([...Object.keys(SENSOR_ROOMS), ...(await listSensorIds())]),
  );
  const since = hours > 0 ? Date.now() - hours * 3_600_000 : 0;

  const sensors = await Promise.all(
    ids.map(async (id) => ({
      id,
      name: roomName(id),
      latest: await getLatest(id),
      history: hours > 0 ? await getHistory(id, since) : undefined,
    })),
  );

  return NextResponse.json({ sensors, ts: Date.now() });
}
