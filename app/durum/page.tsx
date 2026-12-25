import { computeHealth, worst, type HealthItem } from "@/lib/health";
import { listSubscriptions, vapidPublicKey } from "@/lib/push";
import { nowMs } from "@/lib/time";
import { LevelDot } from "../health-strip";
import { Card, SectionTitle, Shell } from "../ui";
import { PushToggle } from "./push-toggle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GROUPS: HealthItem["group"][] = ["Gateway", "Termometreler", "Piller", "Prizler", "Otomasyon", "Sunucu"];

export default async function StatusPage() {
  const now = nowMs();
  const items = await computeHealth(now);
  const level = worst(items);

  return (
    <Shell title="Durum" subtitle="Sistemin sağlığı" refresh={60}>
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

      <SectionTitle>Bildirimler</SectionTitle>
      <Card>
        <p className="mb-3 text-sm text-slate-400">
          Bir şey bozulunca ve düzelince telefona haber gelir: gateway sustu, termometre 1 saattir veri göndermiyor, pil
          azalıyor, otomasyon çalışamadı ya da zamanlayıcısı durdu. Aynı sorun için en fazla 6 saatte bir hatırlatılır.
        </p>
        <PushToggle vapidKey={vapidPublicKey()} subscribers={listSubscriptions().length} />
      </Card>
    </Shell>
  );
}
