import { type NextRequest } from "next/server";
import { checkApiToken } from "@/lib/auth";
import { getLatest } from "@/lib/redis";
import { ROOM_SLUGS, SENSOR_ROOMS, roomName } from "@/lib/config";
import type { SensorReading } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/oda/<slug>?token=...  — Kestirmeler için sade Türkçe metin döndürür.
 *   slug = "yatak" | "calisma" | ... (tek oda)  veya  "hepsi" (tüm odalar)
 * Header gerekmez; token sorgu parametresiyle gelir.
 */
function line(name: string, r: SensorReading | null): string {
  if (!r) return `${name}: veri yok`;
  return `${name} ${r.temp.toFixed(1)} derece, yüzde ${Math.round(r.humidity)} nem`;
}

function text(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  if (!checkApiToken(req)) return text("yetkisiz", 401);
  const { slug } = await params;

  if (slug === "hepsi") {
    const macs = Object.keys(SENSOR_ROOMS);
    const parts = await Promise.all(
      macs.map(async (mac) => line(roomName(mac), await getLatest(mac))),
    );
    return text(parts.length ? `${parts.join(". ")}.` : "Sensör verisi yok.");
  }

  const mac = ROOM_SLUGS[slug];
  if (!mac) return text(`Bilinmeyen oda: ${slug}`, 404);
  return text(line(roomName(mac), await getLatest(mac)));
}
