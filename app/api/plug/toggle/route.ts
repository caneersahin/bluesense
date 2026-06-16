import { NextResponse, type NextRequest } from "next/server";
import { checkApiToken } from "@/lib/auth";
import { togglePlug, tuyaConfigured } from "@/lib/tuya";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/plug/toggle?token=... — prizi aç<->kapat
 * NFC etiketi için ideal: tek dokunuşla tersine çevirir.
 */
export async function GET(req: NextRequest) {
  if (!checkApiToken(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!tuyaConfigured()) {
    return NextResponse.json({ error: "tuya not configured" }, { status: 503 });
  }
  try {
    const state = await togglePlug();
    return NextResponse.json({ ok: true, on: state.on, state });
  } catch (e) {
    return NextResponse.json(
      { error: "tuya request failed", detail: String((e as Error)?.message ?? e) },
      { status: 502 },
    );
  }
}
