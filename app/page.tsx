import Link from "next/link";
import { storeReady, listSensorIds, getLatest, getHistory } from "@/lib/store";
import { tuyaReady } from "@/lib/tuya";
import { listPlugs, plugState, type Plug } from "@/lib/plugs";
import { lastHeartbeat, loadAutomation, nextRun, type Rule } from "@/lib/automation";
import { SENSOR_ROOMS, roomName } from "@/lib/config";
import type { PlugState, SensorReading } from "@/lib/types";
import { panelProtected } from "@/lib/session";
import { ago, istanbulNow, nowMs, shortDate, whenLabel } from "@/lib/time";
import { setPlugAction } from "./actions";
import { SubmitButton } from "./buttons";
import { Sparkline } from "./sparkline";
import { BatteryInfo } from "./battery";
import { HealthStrip } from "./health-strip";
import { computeHealth } from "@/lib/health";
import { energySummary, kwhText, lastSnapshot } from "@/lib/energy";
import { Card, Empty, Notice, SectionTitle, Shell } from "./ui";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SensorView = { id: string; name: string; latest: SensorReading | null; history: SensorReading[] };
type PlugView = {
  plug: Plug;
  state: PlugState | null;
  error: string | null;
  next: { at: number; on: boolean } | null;
  watts: number | null;
  todayKwh: number;
};

async function loadSensors(): Promise<SensorView[]> {
  if (!storeReady()) return [];
  try {
    const ids = Array.from(new Set([...Object.keys(SENSOR_ROOMS), ...(await listSensorIds())]));
    const since = Date.now() - 24 * 3_600_000;
    const views = await Promise.all(
      ids.map(async (id) => ({
        id,
        name: roomName(id),
        latest: await getLatest(id),
        history: await getHistory(id, since),
      })),
    );
    return views.sort((a, b) => a.name.localeCompare(b.name, "tr"));
  } catch {
    return [];
  }
}

async function loadAuto() {
  if (!storeReady()) return null;
  try {
    const [auto, beat] = await Promise.all([loadAutomation(), lastHeartbeat()]);
    return { ...auto, beat };
  } catch {
    return null;
  }
}

function nextFor(plugId: string, rules: Rule[], ctx: Parameters<typeof nextRun>[1]) {
  let best: { at: number; on: boolean } | null = null;
  for (const r of rules) {
    if (r.plugId !== plugId) continue;
    const at = nextRun(r, ctx);
    if (at && (!best || at < best.at)) best = { at, on: r.on };
  }
  return best;
}

function greeting(): string {
  const h = Math.floor(istanbulNow().minutes / 60);
  if (h < 5) return "İyi geceler";
  if (h < 12) return "Günaydın";
  if (h < 18) return "İyi günler";
  return "İyi akşamlar";
}

export default async function Home() {
  const [sensors, plugs, auto, health] = await Promise.all([
    loadSensors(),
    listPlugs().catch(() => [] as Plug[]),
    loadAuto(),
    computeHealth().catch(() => []),
  ]);

  const plugViews: PlugView[] = await Promise.all(
    plugs.map(async (plug) => {
      const next = auto ? nextFor(plug.id, auto.rules, auto) : null;
      const extra = { watts: lastSnapshot(plug.id)?.watts ?? null, todayKwh: energySummary(plug.id).today };
      if (!tuyaReady()) return { plug, state: null, error: "Tuya yapılandırılmadı", next, ...extra };
      try {
        const state = await plugState(plug);
        const raw = (state.raw as { code: string; value: unknown }[] | undefined)?.find((s) => s.code === "cur_power")?.value;
        return { plug, state, error: null, next, ...extra, watts: typeof raw === "number" ? raw / 10 : extra.watts };
      } catch (e) {
        return { plug, state: null, error: String((e as Error)?.message ?? e), next, ...extra };
      }
    }),
  );

  const missing: string[] = [];
  if (!storeReady()) missing.push("Veri deposu (SQLite)");
  if (!tuyaReady()) missing.push("Tuya anahtarları");
  if (!panelProtected()) missing.push("PANEL_PASSWORD (panel herkese açık!)");

  const today = istanbulNow().date;
  const activeRules = auto?.rules.filter((r) => r.enabled).length ?? 0;
  const beatStale = auto?.beat ? nowMs() - auto.beat > 3 * 60_000 : true;

  return (
    <Shell title={greeting()} subtitle={`${shortDate(today)} · BlueSense Home`} refresh={30}>
      {missing.length > 0 && (
        <div className="mb-4">
          <Notice>Eksik ayar: {missing.join(", ")}.</Notice>
        </div>
      )}

      <HealthStrip items={health} />

      {/* Prizler */}
      <section className="grid gap-4 sm:grid-cols-2">
        {plugViews.length === 0 && (
          <div className="sm:col-span-2">
            <Empty>
              Henüz priz yok.{" "}
              <Link href="/prizler" className="text-sky-300 underline underline-offset-4">
                Priz ekle
              </Link>
            </Empty>
          </div>
        )}
        {plugViews.map((v) => (
          <PlugCard key={v.plug.id} view={v} />
        ))}
      </section>

      {/* Otomasyon özeti */}
      {auto && (
        <Link href="/otomasyon" className="mt-4 block">
          <Card className="flex items-center gap-4 transition hover:bg-white/[0.05]">
            <div
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${
                auto.settings.paused ? "bg-amber-400/15 text-amber-300" : "bg-sky-400/15 text-sky-300"
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-100">Otomasyon</p>
              <p className="truncate text-sm text-slate-400">
                {auto.settings.paused
                  ? "Durduruldu"
                  : activeRules === 0
                    ? "Kural yok · eklemek için dokun"
                    : `${activeRules} kural etkin`}
                {activeRules > 0 && beatStale && !auto.settings.paused && " · ⚠ zamanlayıcı sinyali yok"}
              </p>
            </div>
            <span className="text-slate-500">›</span>
          </Card>
        </Link>
      )}

      {/* Sensörler */}
      <SectionTitle
        right={
          <Link href="/gateway" className="text-xs font-medium text-sky-300 hover:text-sky-200">
            Gateway ›
          </Link>
        }
      >
        Odalar
      </SectionTitle>
      <section className="grid gap-4 sm:grid-cols-2">
        {sensors.length === 0 && (
          <div className="sm:col-span-2">
            <Empty>
              {storeReady()
                ? "Henüz sensör verisi yok. Gateway veri gönderince odalar burada görünecek."
                : "Sensör deposu yapılandırılınca odalar burada görünecek."}
            </Empty>
          </div>
        )}
        {sensors.map((s) => (
          <SensorCard key={s.id} s={s} />
        ))}
      </section>

      <p className="mt-10 text-center text-xs text-slate-600">Veriler 30 gün saklanır · 30 sn&apos;de bir yenilenir</p>
    </Shell>
  );
}

function PlugCard({ view }: { view: PlugView }) {
  const { plug, state, error, next, watts, todayKwh } = view;
  const on = state?.on === true;
  const known = state !== null && state.online && state.on !== null;

  const pill = error
    ? { text: "Ulaşılamadı", cls: "bg-red-500/15 text-red-200" }
    : !state
      ? { text: "—", cls: "bg-white/5 text-slate-400" }
      : !state.online
        ? { text: "Çevrimdışı", cls: "bg-amber-400/15 text-amber-200" }
        : state.on === null
          ? { text: "Durum bilinmiyor", cls: "bg-white/5 text-slate-300" }
          : on
            ? { text: "Açık", cls: "bg-emerald-400/15 text-emerald-300" }
            : { text: "Kapalı", cls: "bg-white/[0.06] text-slate-300" };

  return (
    <Card className={`relative overflow-hidden ${on ? "border-emerald-400/20" : ""}`}>
      {on && (
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-emerald-400/15 blur-3xl" />
      )}
      <div className="relative flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold text-white">{plug.name}</p>
          <span className={`mt-1.5 inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${pill.cls}`}>
            {pill.text}
          </span>
          <p className="mt-4 flex items-center gap-1.5 text-sm text-slate-400">
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            {next ? (
              <span>
                {whenLabel(next.at)} <span className={next.on ? "text-emerald-300" : "text-slate-200"}>{next.on ? "açılacak" : "kapanacak"}</span>
              </span>
            ) : (
              <span>Planlı işlem yok</span>
            )}
          </p>
          {(watts !== null || todayKwh > 0) && (
            <p className="mt-1.5 text-xs text-slate-500">
              {watts !== null && <>şu an {watts.toLocaleString("tr-TR")} W</>}
              {watts !== null && " · "}bugün {kwhText(todayKwh)}
            </p>
          )}
        </div>

        {known ? (
          <form action={setPlugAction.bind(null, plug.id, !on)}>
            <SubmitButton
              aria-label={on ? `${plug.name} kapat` : `${plug.name} aç`}
              className={`h-20 w-20 rounded-full border text-sm font-semibold ${
                on
                  ? "border-emerald-300/40 bg-emerald-400 text-emerald-950 shadow-[0_0_40px_-6px_rgba(52,211,153,0.7)]"
                  : "border-white/10 bg-white/[0.06] text-slate-300 hover:bg-white/10"
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
                <path d="M12 3v8" />
                <path d="M6.3 6.3a8 8 0 1 0 11.4 0" />
              </svg>
            </SubmitButton>
          </form>
        ) : (
          <div className="flex flex-col gap-2">
            <form action={setPlugAction.bind(null, plug.id, true)}>
              <SubmitButton className="w-20 rounded-xl bg-emerald-400/90 py-2 text-sm font-semibold text-emerald-950">Aç</SubmitButton>
            </form>
            <form action={setPlugAction.bind(null, plug.id, false)}>
              <SubmitButton className="w-20 rounded-xl bg-white/10 py-2 text-sm font-semibold text-slate-100">Kapat</SubmitButton>
            </form>
          </div>
        )}
      </div>
      {error && <p className="relative mt-3 text-xs text-red-300/80">Tuya: {error}</p>}
    </Card>
  );
}

function SensorCard({ s }: { s: SensorView }) {
  const stale = s.latest ? nowMs() - s.latest.ts > 30 * 60_000 : true;
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <p className="font-medium text-slate-100">{s.name}</p>
        {s.latest && (
          <span className={`text-xs ${stale ? "text-amber-300/80" : "text-slate-500"}`}>{ago(s.latest.ts)}</span>
        )}
      </div>
      {s.latest ? (
        <>
          <div className="mt-3 flex items-end gap-5">
            <div className="text-4xl font-semibold tabular-nums tracking-tight text-white">
              {s.latest.temp.toFixed(1)}
              <span className="ml-1 text-lg font-normal text-slate-400">°C</span>
            </div>
            <div className="pb-1 text-slate-300">
              <span className="text-lg tabular-nums">%{Math.round(s.latest.humidity)}</span>
              <span className="ml-1 text-sm text-slate-500">nem</span>
            </div>
          </div>
          <div className="mt-3">
            <Sparkline points={s.history.map((h) => ({ ts: h.ts, value: h.temp }))} color="#38bdf8" />
          </div>
          <p className="mt-1 text-[11px] text-slate-600">
            Son 24 saat
            {(typeof s.latest.battery === "number" || s.latest.voltage) && " · "}
            <BatteryInfo battery={s.latest.battery} voltage={s.latest.voltage} />
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-slate-500">Veri bekleniyor…</p>
      )}
    </Card>
  );
}
