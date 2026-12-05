// İstanbul saatiyle tarih/saat yardımcıları.
// Türkiye 2016'dan beri yaz saati uygulamıyor: sabit UTC+3.

export const TZ = "Europe/Istanbul";
const OFFSET = "+03:00";

export const DAY_SHORT = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"] as const;
export const DAY_LONG = [
  "Pazartesi",
  "Salı",
  "Çarşamba",
  "Perşembe",
  "Cuma",
  "Cumartesi",
  "Pazar",
] as const;

/** Bir anın İstanbul'daki takvim günü (YYYY-MM-DD) ve gün içindeki dakikası. */
export function istanbulNow(ms = Date.now()): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

/** İstanbul saatindeki "YYYY-MM-DD" + "HH:MM" anını epoch ms'e çevirir. */
export function istanbulMs(date: string, hhmm: string): number {
  return Date.parse(`${date}T${hhmm}:00${OFFSET}`);
}

/** Takvim gününe gün ekler (YYYY-MM-DD). */
export function addDays(date: string, n: number): string {
  const d = new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/** Haftanın günü: 1 = Pazartesi … 7 = Pazar. */
export function weekday(date: string): number {
  const d = new Date(Date.parse(`${date}T00:00:00Z`)).getUTCDay();
  return d === 0 ? 7 : d;
}

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** "5 Ara Cmt" gibi kısa tarih. */
export function shortDate(date: string): string {
  const [, m, d] = date.split("-");
  const months = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
  return `${Number(d)} ${months[Number(m) - 1]} ${DAY_SHORT[weekday(date) - 1]}`;
}

/** Epoch ms için "Bugün 06:30", "Yarın 07:10", "Pzt 06:30", "12 Ara Cum 06:30". */
export function whenLabel(ms: number, now = Date.now()): string {
  const target = istanbulNow(ms);
  const today = istanbulNow(now).date;
  const hhmm = `${String(Math.floor(target.minutes / 60)).padStart(2, "0")}:${String(target.minutes % 60).padStart(2, "0")}`;
  if (target.date === today) return `Bugün ${hhmm}`;
  if (target.date === addDays(today, 1)) return `Yarın ${hhmm}`;
  const diff = (Date.parse(`${target.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  if (diff > 0 && diff < 7) return `${DAY_LONG[weekday(target.date) - 1]} ${hhmm}`;
  return `${shortDate(target.date)} ${hhmm}`;
}

/** "12 sn önce", "3 dk önce"… */
export function ago(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `${s} sn önce`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} dk önce`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} sa önce`;
  return `${Math.round(h / 24)} gün önce`;
}

/** Epoch ms → İstanbul "HH:MM" */
export function clock(ms: number): string {
  const { minutes } = istanbulNow(ms);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Şu an (ms). Sunucu bileşenlerinde her istekte bir kez okunur. */
export function nowMs(): number {
  return Date.now();
}
