import { NextResponse, type NextRequest } from "next/server";
import { checkAutomationToken } from "@/lib/auth";
import { tick } from "@/lib/automation";
import { storeReady } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/automation/tick — saat tıkırtısı.
 * Aynı sunucudaki systemd zamanlayıcısı (bluesense-tick.timer) her dakika çağırır:
 *   Authorization: Bearer <AUTOMATION_TOKEN>
 */
export async function POST(req: NextRequest) {
  if (!checkAutomationToken(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!storeReady()) {
    return NextResponse.json({ error: "store not ready" }, { status: 503 });
  }
  try {
    return NextResponse.json(await tick());
  } catch (e) {
    // Hata sebebi sunucudaki günlüğe (journalctl -u bluesense-tick) düşsün.
    return NextResponse.json(
      { error: "tick failed", detail: String((e as Error)?.message ?? e) },
      { status: 500 },
    );
  }
}
