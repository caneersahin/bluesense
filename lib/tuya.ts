import { TuyaContext } from "@tuya/tuya-connector-nodejs";
import type { PlugState } from "./types";

let _ctx: TuyaContext | null = null;

function ctx(): TuyaContext {
  if (!_ctx) {
    _ctx = new TuyaContext({
      baseUrl: process.env.TUYA_BASE_URL || "https://openapi.tuyaeu.com",
      accessKey: process.env.TUYA_ACCESS_ID ?? "",
      secretKey: process.env.TUYA_ACCESS_SECRET ?? "",
    });
  }
  return _ctx;
}

/** Tuya bulut anahtarları tanımlı mı? (Cihazlar priz listesinden gelir.) */
export function tuyaReady(): boolean {
  return Boolean(process.env.TUYA_ACCESS_ID && process.env.TUYA_ACCESS_SECRET);
}

type StatusItem = { code: string; value: unknown };
type TuyaResponse<T> = { success?: boolean; result?: T; code?: number; msg?: string };

/** Tuya yanıtını doğrular; başarısızsa Tuya'nın gerçek mesajını fırlatır. */
function ensure<T>(res: unknown): T {
  const r = (res ?? {}) as TuyaResponse<T>;
  if (r.success === false || r.result === undefined) {
    throw new Error(
      r.msg ? `${r.msg} (code ${r.code ?? "?"})` : "Tuya isteği başarısız",
    );
  }
  return r.result as T;
}

/** Bir cihazın güncel durumunu okur (çevrimiçi mi + açık mı). */
export async function readSwitch(deviceId: string, switchCode = "switch_1"): Promise<PlugState> {
  const c = ctx();
  const [statusRes, infoRes] = await Promise.all([
    c.request({ method: "GET", path: `/v1.0/iot-03/devices/${deviceId}/status` }),
    c.request({ method: "GET", path: `/v1.0/iot-03/devices/${deviceId}` }),
  ]);
  const status = ensure<StatusItem[]>(statusRes);
  const info = ensure<{ online?: boolean }>(infoRes);
  const sw = status.find((s) => s.code === switchCode);
  return {
    online: Boolean(info.online),
    on: typeof sw?.value === "boolean" ? sw.value : null,
    raw: status,
    ts: Date.now(),
  };
}

/**
 * Cihaza KESİN değer gönderir ("açık olsun" / "kapalı olsun").
 * Asla tersine çevirmez; aynı komut iki kez gitse de sonuç değişmez.
 */
export async function writeSwitch(deviceId: string, switchCode: string, on: boolean): Promise<void> {
  const res = await ctx().request({
    method: "POST",
    path: `/v1.0/iot-03/devices/${deviceId}/commands`,
    body: { commands: [{ code: switchCode, value: on }] },
  });
  ensure<boolean>(res);
}
