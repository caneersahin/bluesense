import { NextResponse, type NextRequest } from "next/server";
import { checkAutomationToken } from "@/lib/auth";
import { tick } from "@/lib/automation";
import { sampleAllIfDue } from "@/lib/energy";
import { notifyHealthIfDue } from "@/lib/notify";
import { storeReady } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/automation/tick — saat tıkırtısı (aynı sunucudaki bluesense-tick.timer, her dakika).
 *   Authorization: Bearer <AUTOMATION_TOKEN>
 * Sırasıyla: otomasyon kuralları · priz okuma/enerji (2 dk'da bir) · sağlık bildirimleri (5 dk'da bir).
 * Biri hata verirse diğerleri yine çalışır; hatalar yanıtta döner (journalctl -u bluesense-tick).
 */
export async function POST(req: NextRequest) {
  if (!checkAutomationToken(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!storeReady()) {
    return NextResponse.json({ error: "store not ready" }, { status: 503 });
  }
  const now = Date.now();
  const errors: string[] = [];
  const run = async <T,>(name: string, fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (e) {
      errors.push(`${name}: ${String((e as Error)?.message ?? e)}`);
      return null;
    }
  };

  const auto = await run("otomasyon", () => tick(now));
  const sampled = await run("enerji", () => sampleAllIfDue(now));
  const notified = await run("bildirim", () => notifyHealthIfDue(now));

  const body = { ...(auto ?? { now: new Date(now).toISOString(), ran: [] }), sampled, notified, errors };
  return NextResponse.json(body, { status: errors.length ? 500 : 200 });
}
