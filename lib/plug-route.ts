import { NextResponse, type NextRequest } from "next/server";
import { checkApiToken } from "./auth";
import { getPlug, type Plug } from "./plugs";
import { tuyaReady } from "./tuya";

/**
 * NFC/Kestirmeler uçlarının ortak girişi: token kontrolü + priz seçimi.
 * ?priz=<kimlik> verilmezse listedeki ilk priz (eski tek-priz adresleri aynen çalışır).
 */
export async function withPlug(
  req: NextRequest,
  fn: (plug: Plug) => Promise<Response>,
): Promise<Response> {
  if (!checkApiToken(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!tuyaReady()) {
    return NextResponse.json({ error: "tuya not configured" }, { status: 503 });
  }
  const plug = await getPlug(req.nextUrl.searchParams.get("priz"));
  if (!plug) {
    return NextResponse.json({ error: "priz bulunamadı" }, { status: 404 });
  }
  try {
    return await fn(plug);
  } catch (e) {
    return NextResponse.json(
      { error: "tuya request failed", detail: String((e as Error)?.message ?? e) },
      { status: 502 },
    );
  }
}
