import { NextResponse, type NextRequest } from "next/server";
import { checkAutomationToken } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GEÇİCİ — kendi sunucumuza taşıma için. Sunucudaki zamanlayıcı anahtarıyla bir kez çağrılır,
 * ayarlar doğrudan sunucudaki gizli dosyaya yazılır. Taşıma bitince bu dosya silinir.
 * Güvenlik: yalnızca AUTOMATION_TOKEN ile ve 1796505924037 (ms) anına kadar çalışır.
 */
const DEADLINE = 1796505924037;
const KEYS = [
  "TUYA_BASE_URL",
  "TUYA_ACCESS_ID",
  "TUYA_ACCESS_SECRET",
  "TUYA_DEVICE_ID",
  "TUYA_SWITCH_CODE",
  "PANEL_PASSWORD",
  "API_TOKEN",
  "INGEST_TOKEN",
] as const;

export async function POST(req: NextRequest) {
  if (Date.now() > DEADLINE || !checkAutomationToken(req)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const out: Record<string, string> = {};
  for (const k of KEYS) out[k] = process.env[k] ?? "";
  return NextResponse.json(out, { headers: { "cache-control": "no-store" } });
}
