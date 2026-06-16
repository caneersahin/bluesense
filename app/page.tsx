import { redisConfigured, listSensorIds, getLatest, getHistory } from "@/lib/redis";
import { tuyaConfigured, getPlugState } from "@/lib/tuya";
import { SENSOR_ROOMS, roomName } from "@/lib/config";
import type { PlugState, SensorReading } from "@/lib/types";
import { panelProtected } from "@/lib/session";
import { setPlugAction, togglePlugAction, logoutAction } from "./actions";
import { AutoRefresh } from "./auto-refresh";
import { Sparkline } from "./sparkline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SensorView = {
  id: string;
  name: string;
  latest: SensorReading | null;
  history: SensorReading[];
};

function ago(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return `${s} sn önce`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} dk önce`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} sa önce`;
  return `${Math.round(h / 24)} gün önce`;
}

async function loadSensors(): Promise<SensorView[]> {
  if (!redisConfigured()) return [];
  try {
    const ids = Array.from(
      new Set([...Object.keys(SENSOR_ROOMS), ...(await listSensorIds())]),
    );
    const since = Date.now() - 24 * 3_600_000;
    const views = await Promise.all(
      ids.map(async (id) => ({
        id,
        name: roomName(id),
        latest: await getLatest(id),
        history: await getHistory(id, since),
      })),
    );
    // En güncelden eskiye doğru sırala
    return views.sort((a, b) => (b.latest?.ts ?? 0) - (a.latest?.ts ?? 0));
  } catch {
    return [];
  }
}

async function loadPlug(): Promise<{ state: PlugState | null; error: string | null }> {
  if (!tuyaConfigured()) return { state: null, error: null };
  try {
    return { state: await getPlugState(), error: null };
  } catch (e) {
    return { state: null, error: String((e as Error)?.message ?? e) };
  }
}

export default async function Home() {
  const [sensors, plug] = await Promise.all([loadSensors(), loadPlug()]);
  const redisOk = redisConfigured();
  const tuyaOk = tuyaConfigured();
  const missing: string[] = [];
  if (!redisOk) missing.push("Upstash Redis (sensör deposu)");
  if (!tuyaOk) missing.push("Tuya (akıllı priz)");
  if (!panelProtected()) missing.push("PANEL_PASSWORD (panel şu an herkese açık!)");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-10">
      <AutoRefresh seconds={30} />

      <header className="mb-6 flex items-center gap-3">
        <div className="h-10 w-10 rounded-xl bg-blue-500/20 grid place-items-center">
          <span className="h-4 w-4 rounded-full bg-blue-400" />
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">BlueSense Home</h1>
          <p className="text-sm text-slate-400">Akıllı ev paneli</p>
        </div>
        {panelProtected() && (
          <form action={logoutAction} className="ml-auto">
            <button
              type="submit"
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800"
            >
              Çıkış
            </button>
          </form>
        )}
      </header>

      {missing.length > 0 && (
        <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          <p className="font-medium">Kurulum eksik</p>
          <p className="mt-1 text-amber-200/80">
            Şu ortam değişkenleri henüz tanımlı değil: {missing.join(", ")}. Değerleri{" "}
            <code className="rounded bg-black/30 px-1">.env.local</code> (yerelde) veya Vercel
            ortam değişkenlerine girince bu uyarı kalkar.
          </p>
        </div>
      )}

      {/* Sensör kartları */}
      <section className="grid gap-4 sm:grid-cols-2">
        {sensors.length === 0 && (
          <div className="sm:col-span-2 rounded-xl border border-slate-700/50 bg-slate-800/30 p-6 text-center text-slate-400">
            {redisOk
              ? "Henüz sensör verisi yok. Gateway veri göndermeye başlayınca odalar burada görünecek."
              : "Sensör deposu yapılandırılınca odalar burada görünecek."}
          </div>
        )}

        {sensors.map((s) => (
          <article
            key={s.id}
            className="rounded-2xl border border-slate-700/50 bg-slate-800/40 p-5"
          >
            <div className="flex items-baseline justify-between">
              <h2 className="font-medium text-slate-100">{s.name}</h2>
              {s.latest && (
                <span className="text-xs text-slate-500">{ago(s.latest.ts)}</span>
              )}
            </div>

            {s.latest ? (
              <>
                <div className="mt-3 flex items-end gap-4">
                  <div className="text-4xl font-semibold tabular-nums">
                    {s.latest.temp.toFixed(1)}
                    <span className="ml-1 text-lg text-slate-400">°C</span>
                  </div>
                  <div className="pb-1 text-slate-300">
                    <span className="tabular-nums">{Math.round(s.latest.humidity)}</span>
                    <span className="ml-0.5 text-sm text-slate-400">% nem</span>
                  </div>
                </div>

                <div className="mt-3">
                  <Sparkline
                    points={s.history.map((h) => ({ ts: h.ts, value: h.temp }))}
                  />
                </div>

                {typeof s.latest.battery === "number" && (
                  <p className="mt-2 text-xs text-slate-500">
                    Pil %{Math.round(s.latest.battery)}
                    {typeof s.latest.rssi === "number" && ` · sinyal ${s.latest.rssi} dBm`}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 text-sm text-slate-500">Veri bekleniyor…</p>
            )}
          </article>
        ))}
      </section>

      {/* Priz kartı */}
      <section className="mt-6">
        <article className="rounded-2xl border border-slate-700/50 bg-slate-800/40 p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-medium">Akıllı Priz</h2>
              <p className="mt-0.5 text-sm text-slate-400">
                {!tuyaOk
                  ? "Yapılandırılmadı"
                  : plug.error
                    ? "Bağlanılamadı"
                    : plug.state
                      ? `${plug.state.online ? "Çevrimiçi" : "Çevrimdışı"} · ${
                          plug.state.on === null
                            ? "durum bilinmiyor"
                            : plug.state.on
                              ? "Açık"
                              : "Kapalı"
                        }`
                      : "—"}
              </p>
            </div>
            <span
              className={`h-3 w-3 rounded-full ${
                plug.state?.on ? "bg-emerald-400" : "bg-slate-600"
              }`}
              aria-hidden
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <form action={setPlugAction.bind(null, true)}>
              <button
                type="submit"
                disabled={!tuyaOk}
                className="rounded-lg bg-emerald-500/90 px-4 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                Aç
              </button>
            </form>
            <form action={setPlugAction.bind(null, false)}>
              <button
                type="submit"
                disabled={!tuyaOk}
                className="rounded-lg bg-slate-600/70 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-500 disabled:opacity-40"
              >
                Kapat
              </button>
            </form>
            <form action={togglePlugAction}>
              <button
                type="submit"
                disabled={!tuyaOk}
                className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700/50 disabled:opacity-40"
              >
                Aç/Kapat
              </button>
            </form>
          </div>

          {plug.error && (
            <p className="mt-3 text-xs text-red-300/80">Tuya: {plug.error}</p>
          )}
        </article>
      </section>

      <footer className="mt-8 text-center text-xs text-slate-600">
        BlueSense Home · veriler 30 gün saklanır
      </footer>
    </main>
  );
}
