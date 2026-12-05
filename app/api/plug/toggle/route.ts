import { NextResponse, type NextRequest } from "next/server";
import { plugState, setPlugTo } from "@/lib/plugs";
import { withPlug } from "@/lib/plug-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/plug/toggle?token=...[&priz=<kimlik>] — prizi aç<->kapat.
 * Elle tetiklenen NFC etiketi için. (Otomasyon bunu KULLANMAZ; kesin komut gönderir.)
 */
export async function GET(req: NextRequest) {
  return withPlug(req, async (plug) => {
    const cur = await plugState(plug);
    const on = cur.on === null ? true : !cur.on;
    await setPlugTo(plug, on);
    return NextResponse.json({ ok: true, on, plug: plug.id });
  });
}
