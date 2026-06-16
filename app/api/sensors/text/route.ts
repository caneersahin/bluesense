import { type NextRequest } from "next/server";
import { checkApiToken } from "@/lib/auth";
import { getLatest, listSensorIds } from "@/lib/redis";
import { SENSOR_ROOMS, roomName } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/sensors/text?token=...
 * Kestirmeler'in "sesli oku" adımı için sade Türkçe metin döndürür.
 * Örn: "Salon 23 derece, yüzde 45 nem. Yatak Odası 21 derece, yüzde 50 nem."
 */
export async function GET(req: NextRequest) {
  if (!checkApiToken(req)) {
    return new Response("yetkisiz", { status: 401 });
  }

  const ids = Array.from(
    new Set([...Object.keys(SENSOR_ROOMS), ...(await listSensorIds())]),
  );

  const parts: string[] = [];
  for (const id of ids) {
    const r = await getLatest(id);
    if (r) {
      parts.push(
        `${roomName(id)} ${Math.round(r.temp)} derece, yüzde ${Math.round(r.humidity)} nem`,
      );
    }
  }

  const text = parts.length ? `${parts.join(". ")}.` : "Henüz sensör verisi yok.";
  return new Response(text, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
