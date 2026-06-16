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

const deviceId = () => process.env.TUYA_DEVICE_ID ?? "";
/** Priz aç/kapat fonksiyon kodu. Çoğu prizde "switch_1", bazılarında "switch". */
const switchCode = () => process.env.TUYA_SWITCH_CODE || "switch_1";

/** Tuya yapılandırması tam mı? */
export function tuyaConfigured(): boolean {
  return Boolean(
    process.env.TUYA_ACCESS_ID &&
      process.env.TUYA_ACCESS_SECRET &&
      process.env.TUYA_DEVICE_ID,
  );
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

/** Prizin güncel durumunu okur (çevrimiçi mi + açık mı). */
export async function getPlugState(): Promise<PlugState> {
  const c = ctx();
  const [statusRes, infoRes] = await Promise.all([
    c.request({
      method: "GET",
      path: `/v1.0/iot-03/devices/${deviceId()}/status`,
    }),
    c.request({ method: "GET", path: `/v1.0/iot-03/devices/${deviceId()}` }),
  ]);

  const status = ensure<StatusItem[]>(statusRes);
  const info = ensure<{ online?: boolean }>(infoRes);
  const sw = status.find((s) => s.code === switchCode());

  return {
    online: Boolean(info.online),
    on: typeof sw?.value === "boolean" ? sw.value : null,
    raw: status,
    ts: Date.now(),
  };
}

/** Prizi açar/kapatır ve yeni durumu döndürür. */
export async function setPlug(on: boolean): Promise<PlugState> {
  const res = await ctx().request({
    method: "POST",
    path: `/v1.0/iot-03/devices/${deviceId()}/commands`,
    body: { commands: [{ code: switchCode(), value: on }] },
  });
  ensure<boolean>(res); // başarısızsa Tuya mesajıyla fırlatır
  // Tuya status sorgusu komutu ~1 sn gecikmeyle yansıtır; başarılı komuttan
  // sonra istenen durumu optimistik döneriz (sonraki okuma teyit eder).
  return { online: true, on, ts: Date.now() };
}

/** Mevcut durumun tersine çevirir (NFC için ideal). */
export async function togglePlug(): Promise<PlugState> {
  const cur = await getPlugState();
  const next = cur.on === null ? true : !cur.on;
  return setPlug(next);
}
