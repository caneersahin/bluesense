import { NextResponse, type NextRequest } from "next/server";
import { plugState } from "@/lib/plugs";
import { withPlug } from "@/lib/plug-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/plug/status?token=...[&priz=<kimlik>] — prizin güncel durumu */
export async function GET(req: NextRequest) {
  return withPlug(req, async (plug) => NextResponse.json(await plugState(plug)));
}
