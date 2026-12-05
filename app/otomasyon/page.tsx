import Link from "next/link";
import { redisConfigured } from "@/lib/redis";
import { listPlugs } from "@/lib/plugs";
import {
  CATCH_UP_MIN,
  isExpired,
  lastHeartbeat,
  loadAutomation,
  nextRun,
  readLog,
  type LogEntry,
  type Rule,
} from "@/lib/automation";
import { DAY_SHORT, ago, clock, istanbulNow, nowMs, shortDate, whenLabel } from "@/lib/time";
import { deleteRuleAction, deleteSkipAction, setPausedAction, toggleRuleAction } from "../actions";
import { SubmitButton } from "../buttons";
import { Card, Empty, Notice, SectionTitle, Shell } from "../ui";
import { RuleForm } from "./rule-form";
import { SkipForm } from "./skip-form";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function AutomationPage({
  searchParams,
}: {
  searchParams: Promise<{ yeni?: string; duzenle?: string }>;
}) {
  const { yeni, duzenle } = await searchParams;

  if (!redisConfigured()) {
    return (
      <Shell title="Otomasyon">
        <Notice>Otomasyon için Upstash Redis ayarları gerekli.</Notice>
      </Shell>
    );
  }

  let loaded;
  try {
    loaded = await Promise.all([loadAutomation(), listPlugs(), readLog(30), lastHeartbeat()]);
  } catch (e) {
    return (
      <Shell title="Otomasyon">
        <Notice tone="red">
          Veritabanına (Upstash) ulaşılamıyor, otomasyon şu an çalışamaz. Prizler ana ekrandan elle kontrol
          edilebilir. <span className="opacity-70">({String((e as Error)?.message ?? e)})</span>
        </Notice>
      </Shell>
    );
  }
  const [auto, plugs, log, beat] = loaded;
  const { rules, settings, skips } = auto;
  const today = istanbulNow().date;
  const plugName = (id: string) => plugs.find((p) => p.id === id)?.name ?? "Silinmiş priz";
  const editing = duzenle ? rules.find((r) => r.id === duzenle) : undefined;
  const showForm = Boolean(yeni) || Boolean(editing);

  const beatAge = beat ? nowMs() - beat : null;
  const beatOk = beatAge !== null && beatAge < 3 * 60_000;

  const sorted = [...rules].sort((a, b) =>
    a.plugId === b.plugId ? a.time.localeCompare(b.time) : plugName(a.plugId).localeCompare(plugName(b.plugId), "tr"),
  );
  const upcomingSkips = Object.entries(skips)
    .filter(([d]) => d >= today)
    .sort(([a], [b]) => a.localeCompare(b));

  return (
    <Shell
      title="Otomasyon"
      subtitle="Prizleri gün ve saate göre aç / kapat"
      refresh={showForm ? undefined : 60}
      action={
        <form action={setPausedAction.bind(null, !settings.paused)}>
          <SubmitButton
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              settings.paused
                ? "bg-emerald-400 text-emerald-950"
                : "border border-white/10 text-slate-300 hover:bg-white/5"
            }`}
          >
            {settings.paused ? "Devam ettir" : "Durdur"}
          </SubmitButton>
        </form>
      }
    >
      {/* Durum */}
      <div className="space-y-3">
        {settings.paused && (
          <Notice>Otomasyon durduruldu. Hiçbir kural çalışmaz; tekrar başlatmak için “Devam ettir”.</Notice>
        )}
        <div className="flex items-center gap-2.5 px-1 text-sm">
          <span className={`h-2 w-2 rounded-full ${beatOk ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]" : "bg-red-400"}`} />
          <span className={beatOk ? "text-slate-400" : "text-red-200"}>
            {beat
              ? beatOk
                ? `Zamanlayıcı çalışıyor · son sinyal ${ago(beat)}`
                : `Zamanlayıcıdan ${ago(beat)} beri sinyal yok — kurallar çalışmaz`
              : "Zamanlayıcıdan henüz sinyal gelmedi — kurallar çalışmaz"}
          </span>
        </div>
      </div>

      {/* Form */}
      {showForm ? (
        <Card className="mt-5">
          <p className="mb-4 font-semibold text-white">{editing ? "Kuralı düzenle" : "Yeni kural"}</p>
          {plugs.length === 0 ? (
            <Empty>
              Önce bir priz ekle.{" "}
              <Link href="/prizler" className="text-sky-300 underline underline-offset-4">Prizler</Link>
            </Empty>
          ) : (
            <RuleForm
              plugs={plugs.map((p) => ({ id: p.id, name: p.name }))}
              rule={editing}
              today={today}
            />
          )}
        </Card>
      ) : (
        <Link
          href="/otomasyon?yeni=1"
          className="mt-5 flex items-center justify-center gap-2 rounded-2xl bg-sky-400 py-3 text-sm font-semibold text-sky-950 transition hover:bg-sky-300 active:scale-[0.98]"
        >
          <span className="text-lg leading-none">+</span> Yeni kural
        </Link>
      )}

      {/* Kurallar */}
      <SectionTitle>Kurallar</SectionTitle>
      {sorted.length === 0 ? (
        <Empty>
          Henüz kural yok. Örneğin “Hafta içi 06:30 aç” ve “Hafta içi 07:10 kapat”.
        </Empty>
      ) : (
        <div className="space-y-3">
          {sorted.map((r) => (
            <RuleCard key={r.id} rule={r} plug={plugName(r.plugId)} next={nextRun(r, auto)} />
          ))}
        </div>
      )}

      {/* İstisna günleri */}
      <SectionTitle>Çalışmayacağı günler</SectionTitle>
      <Card>
        <p className="mb-4 text-sm text-slate-400">
          İzin, tatil gibi günler. Bu tarihlerde hiçbir kural çalışmaz.
        </p>
        {upcomingSkips.length > 0 && (
          <ul className="mb-4 divide-y divide-white/5">
            {upcomingSkips.map(([date, note]) => (
              <li key={date} className="flex items-center gap-3 py-2.5">
                <span className="w-28 shrink-0 text-sm font-medium text-slate-200">{shortDate(date)}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-slate-400">{note || "—"}</span>
                <form action={deleteSkipAction.bind(null, date)}>
                  <SubmitButton className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-white/5 hover:text-red-300">
                    Kaldır
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
        <SkipForm today={today} />
      </Card>

      {/* Kayıt */}
      <SectionTitle>Son çalışmalar</SectionTitle>
      {log.length === 0 ? (
        <Empty>Kurallar çalıştıkça burada görünecek.</Empty>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-white/5">
            {log.map((e, i) => (
              <LogRow key={`${e.ts}-${i}`} e={e} />
            ))}
          </ul>
        </Card>
      )}

      <p className="mt-8 px-1 text-xs leading-relaxed text-slate-600">
        Kural saatinde önce prizin durumu okunur; zaten istenen durumdaysa komut gönderilmez. Değilse “açık olsun /
        kapalı olsun” komutu gider ve birkaç saniye sonra doğrulanır. Elle yapılan değişikliklere karışılmaz: kural
        yalnızca kendi saatinde bir kez çalışır. Zamanlayıcı bir dakikayı kaçırırsa kural {CATCH_UP_MIN} dakika içinde yine uygulanır.
      </p>
    </Shell>
  );
}

function RuleCard({ rule, plug, next }: { rule: Rule; plug: string; next: number | null }) {
  const expired = isExpired(rule);
  const dim = !rule.enabled || expired;
  return (
    <Card className={dim ? "opacity-60" : ""}>
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <span className="text-3xl font-semibold tabular-nums tracking-tight text-white">{rule.time}</span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                rule.on ? "bg-emerald-400/15 text-emerald-300" : "bg-white/10 text-slate-200"
              }`}
            >
              {rule.on ? "Aç" : "Kapat"}
            </span>
          </div>
          <p className="mt-1 truncate text-sm text-slate-400">{plug}</p>
        </div>

        <form action={toggleRuleAction.bind(null, rule.id)}>
          <SubmitButton
            aria-label={rule.enabled ? "Kuralı kapat" : "Kuralı aç"}
            noSpinner
            className={`h-7 w-12 rounded-full p-0.5 ${rule.enabled ? "bg-sky-400" : "bg-white/15"}`}
          >
            <span
              className={`block h-6 w-6 rounded-full bg-white shadow transition-transform ${
                rule.enabled ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </SubmitButton>
        </form>
      </div>

      <div className="mt-3">
        {rule.once ? (
          <span className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-slate-300">
            Tek seferlik · {shortDate(rule.once)}
          </span>
        ) : (
          <div className="flex gap-1">
            {DAY_SHORT.map((d, i) => (
              <span
                key={d}
                className={`w-9 rounded-md py-1 text-center text-[11px] font-semibold ${
                  rule.days.includes(i + 1) ? "bg-sky-400/15 text-sky-200" : "text-slate-600"
                }`}
              >
                {d}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center gap-2 border-t border-white/5 pt-3 text-sm">
        <span className="min-w-0 flex-1 truncate text-slate-400">
          {expired
            ? "Tarihi geçti"
            : !rule.enabled
              ? "Kapalı"
              : next
                ? `Sonraki: ${whenLabel(next)}`
                : "Planlı çalışma yok"}
        </span>
        <Link
          href={`/otomasyon?duzenle=${rule.id}`}
          className="rounded-lg px-2.5 py-1 text-slate-300 hover:bg-white/5"
        >
          Düzenle
        </Link>
        <form action={deleteRuleAction.bind(null, rule.id)}>
          <SubmitButton
            confirm="Bu kural silinsin mi?"
            className="rounded-lg px-2.5 py-1 text-slate-500 hover:bg-white/5 hover:text-red-300"
          >
            Sil
          </SubmitButton>
        </form>
      </div>
    </Card>
  );
}

function LogRow({ e }: { e: LogEntry }) {
  const icon =
    e.status === "done"
      ? { c: "bg-emerald-400/15 text-emerald-300", t: "✓" }
      : e.status === "already"
        ? { c: "bg-white/10 text-slate-300", t: "=" }
        : { c: "bg-red-500/15 text-red-300", t: "!" };
  return (
    <li className="flex gap-3 px-5 py-3">
      <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${icon.c}`}>
        {icon.t}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-200">
          {e.plugName} · {e.time} {e.on ? "aç" : "kapat"}
        </p>
        <p className={`text-xs ${e.status === "failed" ? "text-red-300/90" : "text-slate-500"}`}>{e.detail}</p>
      </div>
      <span className="shrink-0 text-right text-xs text-slate-500">
        {shortDate(istanbulNow(e.ts).date)}
        <br />
        {clock(e.ts)}
      </span>
    </li>
  );
}
