// Sağlık değişimlerini bildirime çevirir. Tıkırtıdan 5 dakikada bir çağrılır.
//  - "sorun" (bad) olan her şey bildirilir; "uyarı" yalnızca piller, gateway çökmesi ve başarısız otomasyon için.
//  - Aynı sorun için en fazla 6 saatte bir hatırlatma; düzelince "düzeldi" bildirimi.

import { kvGet, kvSet } from "./db";
import { computeHealth, type HealthItem, type Level } from "./health";
import { listSubscriptions, sendPush } from "./push";

const PREV = "bs:health:prev";
const REMIND_MS = 6 * 3600_000;
type Prev = Record<string, { level: Level; notifiedAt: number; title: string }>;

function notifiable(i: HealthItem): boolean {
  // Prizler sürekli okunmadığı için son durumları eski olabilir; bildirim gönderilmez.
  if (i.group === "Prizler") return false;
  if (i.level === "bad") return true;
  if (i.level === "warn") return i.group === "Piller" || i.id === "gw-crash" || i.id === "auto-fail";
  return false;
}

export async function notifyHealthIfDue(now = Date.now()): Promise<number> {
  if (Math.floor(now / 60_000) % 5 !== 0) return 0;
  const items = await computeHealth(now);
  const prev = kvGet<Prev>(PREV) ?? {};
  const next: Prev = {};
  const alerts: string[] = [];
  const recovered: string[] = [];

  for (const i of items) {
    const p = prev[i.id];
    if (notifiable(i)) {
      const changed = !p || p.level !== i.level || !notifiable({ ...i, level: p.level });
      if (changed || now - p.notifiedAt >= REMIND_MS) {
        alerts.push(`${i.level === "bad" ? "⛔" : "⚠️"} ${i.group === "Piller" ? `${i.title} pili` : i.title}: ${i.detail}`);
        next[i.id] = { level: i.level, notifiedAt: now, title: i.title };
      } else {
        next[i.id] = p;
      }
    } else if (p && notifiable({ ...i, level: p.level })) {
      recovered.push(`✅ ${i.title}: düzeldi`);
    }
  }
  kvSet(PREV, next);
  if (!listSubscriptions().length || (!alerts.length && !recovered.length)) return 0;

  const lines = [...alerts, ...recovered];
  const title = alerts.length
    ? `BlueSense: ${alerts.length} sorun`
    : "BlueSense: sorun giderildi";
  return sendPush({ title, body: lines.slice(0, 6).join("\n"), tag: "health" });
}
