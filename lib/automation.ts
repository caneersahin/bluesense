// Otomasyon: haftalık / tek seferlik aç-kapat kuralları.
//
// Saat tıkırtısı dışarıdan gelir: kendi sunucumuzdaki systemd zamanlayıcısı her dakika
// POST /api/automation/tick çağırır. Kurallar, kontrol ve kayıt burada.
//
// Güvenlik ilkeleri:
//  - Kural saatinde prize "tersine çevir" değil, KESİN durum gönderilir; önce okunur,
//    zaten istenen durumdaysa komut gitmez (ensurePlug).
//  - Her kural her gün en fazla bir kez başarıyla çalışır (Redis kilidi).
//  - Tıkırtı kaçarsa kural saatinden sonraki CATCH_UP_MIN dakika boyunca yine uygulanır.
//  - Kural kaydedildiği andan önceki bir saat için çalışmaz (06:35'te eklenen 06:30
//    kuralı o gün hemen tetiklenmez).

import { redis } from "./redis";
import { ensurePlug, getPlug, type EnsureResult } from "./plugs";
import { addDays, istanbulMs, istanbulNow, weekday } from "./time";

export type Rule = {
  id: string;
  plugId: string;
  /** true = aç, false = kapat */
  on: boolean;
  /** "HH:MM" (İstanbul saati) */
  time: string;
  /** 1=Pzt … 7=Paz. Tek seferlik kuralda boş. */
  days: number[];
  /** Tek seferlik kural tarihi (YYYY-MM-DD). Varsa days yok sayılır. */
  once?: string;
  enabled: boolean;
  /** Son düzenleme anı (ms); bundan önceki saatler için çalışmaz */
  updatedAt: number;
};

export type Settings = {
  /** Bütün otomasyon durduruldu mu */
  paused: boolean;
};

/** Tarih → not (izin, tatil…). O gün hiçbir kural çalışmaz. */
export type Skips = Record<string, string>;

export type LogEntry = {
  ts: number;
  ruleId: string;
  plugId: string;
  plugName: string;
  on: boolean;
  time: string;
  status: EnsureResult["status"];
  detail: string;
};

const RULES = "bs:auto:rules";
const SETTINGS = "bs:auto:settings";
const SKIPS = "bs:auto:skips";
const LOG = "bs:auto:log";
const HEARTBEAT = "bs:auto:heartbeat";
const runKey = (ruleId: string, date: string, time: string) => `bs:auto:run:${ruleId}:${date}:${time}`;
const tryKey = (ruleId: string, date: string) => `bs:auto:try:${ruleId}:${date}`;

/** Tıkırtı kaçarsa kural kaç dakika boyunca yine denenir. */
export const CATCH_UP_MIN = 10;
const LOG_MAX = 200;

// ---------- okuma / yazma ----------

export async function loadAutomation(): Promise<{ rules: Rule[]; settings: Settings; skips: Skips }> {
  const [rules, settings, skips] = await redis().mget<[Rule[] | null, Settings | null, Skips | null]>(
    RULES,
    SETTINGS,
    SKIPS,
  );
  return {
    rules: rules ?? (await seedRules()),
    settings: settings ?? { paused: false },
    skips: skips ?? {},
  };
}

/**
 * İlk kurulum: kural kaydı hiç yoksa (null) kullanıcının istediği varsayılanlar BİR KEZ
 * yazılır — hafta içi 06:30 aç, 07:10 kapat (ilk priz). Silinir/değiştirilirse geri gelmez
 * (boş liste de bir kayıttır).
 */
async function seedRules(): Promise<Rule[]> {
  const plug = await getPlug();
  if (!plug) return [];
  const now = Date.now();
  const seed: Rule[] = [
    { id: "sabah-ac", plugId: plug.id, on: true, time: "06:30", days: [1, 2, 3, 4, 5], enabled: true, updatedAt: now },
    { id: "sabah-kapat", plugId: plug.id, on: false, time: "07:10", days: [1, 2, 3, 4, 5], enabled: true, updatedAt: now },
  ];
  const ok = await redis().set(RULES, seed, { nx: true });
  if (ok === "OK") return seed;
  return (await redis().get<Rule[]>(RULES)) ?? [];
}

export const saveRules = (rules: Rule[]) => redis().set(RULES, rules);
export const saveSettings = (s: Settings) => redis().set(SETTINGS, s);
export const saveSkips = (s: Skips) => redis().set(SKIPS, s);

export async function readLog(limit = 50): Promise<LogEntry[]> {
  return ((await redis().lrange(LOG, 0, limit - 1)) as LogEntry[]) ?? [];
}

export async function lastHeartbeat(): Promise<number | null> {
  return (await redis().get<number>(HEARTBEAT)) ?? null;
}

async function appendLog(e: LogEntry): Promise<void> {
  await redis().lpush(LOG, e);
  await redis().ltrim(LOG, 0, LOG_MAX - 1);
}

// ---------- takvim ----------

/** Kural bu tarihte çalışacak mı (istisna/duraklatma hariç)? */
export function occursOn(rule: Rule, date: string): boolean {
  if (rule.once) return rule.once === date;
  return rule.days.includes(weekday(date));
}

/** Kuralın bir sonraki çalışma anı (ms) — yoksa null. */
export function nextRun(rule: Rule, ctx: { settings: Settings; skips: Skips }, now = Date.now()): number | null {
  if (!rule.enabled || ctx.settings.paused) return null;
  const today = istanbulNow(now).date;
  for (let i = 0; i <= 400; i++) {
    const date = addDays(today, i);
    if (rule.once && date > rule.once) return null;
    if (!occursOn(rule, date) || ctx.skips[date] !== undefined) continue;
    const at = istanbulMs(date, rule.time);
    if (at > now) return at;
  }
  return null;
}

/** Tek seferlik kuralın tarihi geçti mi? */
export function isExpired(rule: Rule, now = Date.now()): boolean {
  return Boolean(rule.once) && istanbulMs(rule.once!, rule.time) + CATCH_UP_MIN * 60_000 < now;
}

// ---------- tıkırtı ----------

export type TickResult = {
  now: string;
  ran: { ruleId: string; status: string; detail: string }[];
};

export async function tick(now = Date.now()): Promise<TickResult> {
  const db = redis();
  await db.set(HEARTBEAT, now);
  const { rules, settings, skips } = await loadAutomation();
  const today = istanbulNow(now).date;
  const out: TickResult = { now: new Date(now).toISOString(), ran: [] };
  if (settings.paused) return out;

  for (const rule of rules) {
    if (!rule.enabled) continue;
    // Gece yarısını aşan yakalama penceresi için dünü de kontrol et.
    for (const date of [today, addDays(today, -1)]) {
      if (!occursOn(rule, date) || skips[date] !== undefined) continue;
      const at = istanbulMs(date, rule.time);
      if (now < at || now >= at + CATCH_UP_MIN * 60_000) continue;
      if (at < rule.updatedAt) continue; // kural bu saatten sonra kaydedildi

      // Kilit: aynı kural aynı gün iki kez çalışmasın (eşzamanlı tıkırtılar dahil).
      const claimed = await db.set(runKey(rule.id, date, rule.time), "running", { nx: true, ex: 120 });
      if (claimed !== "OK") continue;

      const plug = await getPlug(rule.plugId);
      let result: EnsureResult;
      if (!plug) {
        result = { status: "failed", detail: "Priz bulunamadı (silinmiş olabilir)" };
      } else {
        try {
          result = await ensurePlug(plug, rule.on);
        } catch (e) {
          result = { status: "failed", detail: String((e as Error)?.message ?? e) };
        }
      }

      if (result.status === "failed") {
        // Kilidi bırak: bir sonraki dakika yeniden denensin (pencere bitene dek).
        const n = await db.incr(tryKey(rule.id, date));
        await db.expire(tryKey(rule.id, date), 2 * 86_400);
        const last = now + 60_000 >= at + CATCH_UP_MIN * 60_000;
        if (last) await db.set(runKey(rule.id, date, rule.time), "failed", { ex: 3 * 86_400 });
        else await db.del(runKey(rule.id, date, rule.time));
        result = {
          status: "failed",
          detail: `${result.detail} · deneme ${n}${last ? ", vazgeçildi" : ", 1 dk sonra tekrar denenecek"}`,
        };
      } else {
        await db.set(runKey(rule.id, date, rule.time), "done", { ex: 3 * 86_400 });
      }

      await appendLog({
        ts: Date.now(),
        ruleId: rule.id,
        plugId: rule.plugId,
        plugName: plug?.name ?? rule.plugId,
        on: rule.on,
        time: rule.time,
        status: result.status,
        detail: result.detail,
      });
      out.ran.push({ ruleId: rule.id, status: result.status, detail: result.detail });
    }
  }
  return out;
}
