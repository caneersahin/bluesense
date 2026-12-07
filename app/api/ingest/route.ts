import { NextResponse, type NextRequest } from "next/server";
import { checkIngestToken } from "@/lib/auth";
import { saveReading } from "@/lib/store";
import { SENSOR_ROOMS, normalizeId, roomName } from "@/lib/config";
import { noteGatewayContact } from "@/lib/gateway";
import type { SensorReading } from "@/lib/types";

export const runtime = "nodejs";

// Gateway tek ölçüm ya da ölçüm dizisi gönderebilir. Alan adlarında esnek
// davranıyoruz çünkü farklı gateway uygulamaları farklı isimler kullanır
// (temp/tempc/temperature, humidity/hum, battery/batt ...).
type AnyRecord = Record<string, unknown>;

function num(...vals: unknown[]): number | undefined {
  for (const v of vals) {
    const n = typeof v === "string" ? parseFloat(v) : (v as number);
    if (typeof n === "number" && Number.isFinite(n)) return n;
  }
  return undefined;
}

function parseReading(item: AnyRecord): SensorReading | null {
  const rawId =
    item.id ?? item.mac ?? item.address ?? item.device ?? item.devicename;
  if (!rawId) return null;
  const id = normalizeId(String(rawId));

  const temp = num(item.temp, item.tempc, item.temperature);
  const humidity = num(item.humidity, item.hum);
  if (temp === undefined || humidity === undefined) return null;

  return {
    id,
    name: roomName(id),
    temp,
    humidity,
    battery: num(item.battery, item.batt, item.bat),
    // milivolt; volt olarak gelirse (ör. 3.01) çevir
    voltage: ((v) => (v === undefined ? undefined : v < 10 ? Math.round(v * 1000) : Math.round(v)))(
      num(item.voltage, item.volt, item.mv, item.battery_mv),
    ),
    rssi: num(item.rssi),
    ts: num(item.ts, item.timestamp) ?? Date.now(),
  };
}

export async function POST(req: NextRequest) {
  if (!checkIngestToken(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const items = (Array.isArray(body) ? body : [body]) as AnyRecord[];
  const saved: string[] = [];
  for (const item of items) {
    const reading = parseReading(item);
    if (reading) {
      await saveReading(reading);
      saved.push(reading.id);
    }
  }

  if (saved.length === 0) {
    return NextResponse.json(
      { error: "no valid readings", hint: "id + temp + humidity gerekli" },
      { status: 422 },
    );
  }
  noteGatewayContact(saved.length, req.headers.get("user-agent") ?? "");
  // Gateway ekranında oda adlarını gösterebilsin diye eşleme de döner.
  return NextResponse.json({ ok: true, saved, names: SENSOR_ROOMS });
}
