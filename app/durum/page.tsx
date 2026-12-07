import { computeHealth, worst, type HealthItem } from "@/lib/health";
import { energyPrice, energySummary, kwhText, lastSnapshot, tlText } from "@/lib/energy";
import { listPlugs } from "@/lib/plugs";
import { listSubscriptions, vapidPublicKey } from "@/lib/push";
import { DAY_SHORT, nowMs, weekday } from "@/lib/time";
import { LevelDot } from "../health-strip";
import { Card, Empty, SectionTitle, Shell } from "../ui";
import { PriceForm } from "./price-form";
import { PushToggle } from "./push-toggle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GROUPS: HealthItem["group"][] = ["Gateway", "Termometreler", "Piller", "Prizler", "Otomasyon", "Sunucu"];

export default async function StatusPage() {
  const now = nowMs();
  const [items, plugs] = await Promise.all([computeHealth(now), listPlugs().catch(() => [])]);
  const level = worst(items);
  const price = energyPrice();
  const energy = plugs.map((p) => ({ plug: p, snap: lastSnapshot(p.id), sum: energySummary(p.id, now) }));

  return (
    <Shell title="Durum" subtitle="Sistemin sağlığı ve enerji tüketimi" refresh={60}>
      <Card
        className={
          level === "bad" ? "border-red-400/25 bg-red-500/[0.06]" : level === "warn" ? "border-amber-400/20 bg-amber-400/[0.05]" : "border-emerald-400/15 bg-emerald-400/[0.04]"
        }
      >
        <div className="flex items-center gap-3">
          <LevelDot level={level} />
          <p className="font-medium text-white">
            {level === "ok" ? "Her şey yolunda" : level === "warn" ? "Dikkat edilecek şeyler var" : "Sorun var"}
          </p>
        </div>
      </Card>

      {GROUPS.map((g) => {
        const list = items.filter((i) => i.group === g);
        if (!list.length) return null;
        return (
          <div key={g}>
            <SectionTitle>{g}</SectionTitle>
            <Card className="p-0">
              <ul className="divide-y divide-white/5">
                {list.map((i) => (
                  <li key={i.id} className="flex items-start gap-3 px-5 py-3">
                    <LevelDot level={i.level} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-100">{i.title}</p>
                      <p className={`text-xs ${i.level === "bad" ? "text-red-300" : i.level === "warn" ? "text-amber-200" : "text-slate-400"}`}>
                        {i.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        );
      })}

      <SectionTitle>Enerji tüketimi</SectionTitle>
      {energy.length === 0 ? (
        <Empty>Priz yok.</Empty>
      ) : (
        <div className="space-y-3">
          {energy.map(({ plug, snap, sum }) => {
            const max = Math.max(0.01, ...sum.week.map((d) => d.kwh));
            return (
              <Card key={plug.id}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-medium text-slate-100">{plug.name}</p>
                  <p className="text-sm text-slate-400">
                    {snap?.watts !== null && snap?.watts !== undefined ? (
                      <>
                        şu an <span className="font-semibold text-white">{snap.watts.toLocaleString("tr-TR")} W</span>
                      </>
                    ) : (
                      "güç ölçülmüyor"
                    )}
                  </p>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-black/20 px-3 py-2.5">
                    <p className="text-xs text-slate-500">Bugün</p>
                    <p className="text-lg font-semibold text-white">{kwhText(sum.today)}</p>
                    {price !== null && <p className="text-xs text-slate-400">{tlText(sum.today * price)}</p>}
                  </div>
                  <div className="rounded-2xl bg-black/20 px-3 py-2.5">
                    <p className="text-xs text-slate-500">Bu ay</p>
                    <p className="text-lg font-semibold text-white">{kwhText(sum.month)}</p>
                    {price !== null && <p className="text-xs text-slate-400">{tlText(sum.month * price)}</p>}
                  </div>
                </div>
                <div className="mt-4 flex items-end gap-1.5" aria-label="Son 7 gün">
                  {sum.week.map((d) => (
                    <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                      <div className="flex h-16 w-full items-end">
                        <div
                          className="w-full rounded-t-md bg-sky-400/70"
                          style={{ height: `${Math.max(2, (d.kwh / max) * 100)}%` }}
                          title={`${d.date}: ${kwhText(d.kwh)}`}
                        />
                      </div>
                      <span className="text-[10px] text-slate-500">{DAY_SHORT[weekday(d.date) - 1]}</span>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
          <Card>
            <PriceForm price={price} />
            <p className="mt-3 text-xs text-slate-500">
              Tüketim, prizin anlık gücü 2 dakikada bir okunup zamanla çarpılarak hesaplanır (ölçüm 7 Aralık 2026’da başladı).
            </p>
          </Card>
        </div>
      )}

      <SectionTitle>Bildirimler</SectionTitle>
      <Card>
        <p className="mb-3 text-sm text-slate-400">
          Bir şey bozulunca ve düzelince telefona haber gelir: gateway sustu, termometre 1 saattir veri göndermiyor, pil
          azalıyor, priz çevrimdışı, otomasyon zamanlayıcısı durdu. Aynı sorun için en fazla 6 saatte bir hatırlatılır.
        </p>
        <PushToggle vapidKey={vapidPublicKey()} subscribers={listSubscriptions().length} />
      </Card>
    </Shell>
  );
}
