import { NextResponse, type NextRequest } from "next/server";
import { checkAutomationToken } from "@/lib/auth";
import { tick } from "@/lib/automation";
import { redisConfigured } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/automation/tick — saat tıkırtısı.
 * Kendi sunucumuzdaki systemd zamanlayıcısı her dakika çağırır:
 *   Authorization: Bearer <AUTOMATION_TOKEN>
 */
export async function POST(req: NextRequest) {
  if (!checkAutomationToken(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!redisConfigured()) {
    return NextResponse.json({ error: "redis not configured" }, { status: 503 });
  }
  try {
    return NextResponse.json(await tick());
  } catch (e) {
    // Hata sebebi sunucudaki günlüğe (journalctl -u bluesense-tick) düşsün.
    const err = e as Error;
    return NextResponse.json(
      {
        error: "tick failed",
        detail: String(err?.message ?? e),
        cause: String((err?.cause as Error | undefined)?.message ?? err?.cause ?? ""),
        redisHost: (() => {
          try {
            return new URL(process.env.UPSTASH_REDIS_REST_URL ?? "").host;
          } catch {
            return "geçersiz";
          }
        })(),
      },
      { status: 500 },
    );
  }
}
