import { NextResponse, type NextRequest } from "next/server";
import { checkApiToken } from "@/lib/auth";
import { setPlug, tuyaConfigured } from "@/lib/tuya";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Prizi açıkça aç/kapat.
 *  - GET  /api/plug?token=...&state=on|off   (NFC/Kestirmeler için kolay)
 *  - POST /api/plug   body: { "state": "on" | "off" }  veya  { "on": true }
 */
async function handle(req: NextRequest, desired: boolean | null) {
  if (!checkApiToken(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (desired === null) {
    return NextResponse.json(
      { error: "state gerekli (on|off)" },
      { status: 400 },
    );
  }
  if (!tuyaConfigured()) {
    return NextResponse.json({ error: "tuya not configured" }, { status: 503 });
  }
  try {
    const state = await setPlug(desired);
    return NextResponse.json({ ok: true, on: state.on, state });
  } catch (e) {
    return NextResponse.json(
      { error: "tuya request failed", detail: String((e as Error)?.message ?? e) },
      { status: 502 },
    );
  }
}

function parseState(value: unknown): boolean | null {
  if (value === true || value === "on" || value === "1" || value === "true") return true;
  if (value === false || value === "off" || value === "0" || value === "false") return false;
  return null;
}

export async function GET(req: NextRequest) {
  return handle(req, parseState(req.nextUrl.searchParams.get("state")));
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    // gövde yoksa sorgu parametresine düş
  }
  const fromBody = parseState(body.state ?? body.on);
  const desired = fromBody ?? parseState(req.nextUrl.searchParams.get("state"));
  return handle(req, desired);
}
