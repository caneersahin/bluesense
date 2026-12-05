import { NextResponse, type NextRequest } from "next/server";
import { setPlugTo } from "@/lib/plugs";
import { withPlug } from "@/lib/plug-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Prizi açıkça aç/kapat.
 *  - GET  /api/plug?token=...&state=on|off[&priz=<kimlik>]   (NFC/Kestirmeler için kolay)
 *  - POST /api/plug   body: { "state": "on" | "off" }  veya  { "on": true }
 */
function parseState(value: unknown): boolean | null {
  if (value === true || value === "on" || value === "1" || value === "true") return true;
  if (value === false || value === "off" || value === "0" || value === "false") return false;
  return null;
}

function handle(req: NextRequest, desired: boolean | null) {
  if (desired === null) {
    return Promise.resolve(
      NextResponse.json({ error: "state gerekli (on|off)" }, { status: 400 }),
    );
  }
  return withPlug(req, async (plug) => {
    await setPlugTo(plug, desired);
    return NextResponse.json({ ok: true, on: desired, plug: plug.id });
  });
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
  return handle(req, fromBody ?? parseState(req.nextUrl.searchParams.get("state")));
}
