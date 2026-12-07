import Link from "next/link";
import type { HealthItem, Level } from "@/lib/health";

const dot: Record<Level, string> = {
  ok: "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.7)]",
  warn: "bg-amber-400",
  bad: "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.7)]",
};

export function LevelDot({ level }: { level: Level }) {
  return <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${dot[level]}`} />;
}

/** Ana ekranın en üstündeki sistem durumu şeridi: her zaman görünür, dokununca ayrıntı. */
export function HealthStrip({ items }: { items: HealthItem[] }) {
  const bad = items.filter((i) => i.level === "bad");
  const warn = items.filter((i) => i.level === "warn");
  const level: Level = bad.length ? "bad" : warn.length ? "warn" : "ok";
  const tone =
    level === "bad"
      ? "border-red-400/25 bg-red-500/[0.08]"
      : level === "warn"
        ? "border-amber-400/20 bg-amber-400/[0.06]"
        : "border-emerald-400/15 bg-emerald-400/[0.05]";
  const issues = [...bad, ...warn].slice(0, 3);
  return (
    <Link href="/durum" className={`mb-4 block rounded-2xl border px-4 py-3 transition hover:bg-white/[0.04] ${tone}`}>
      <div className="flex items-start gap-3">
        <LevelDot level={level} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-100">
            {level === "ok"
              ? "Sistem: her şey yolunda"
              : `Sistem: ${bad.length ? `${bad.length} sorun` : ""}${bad.length && warn.length ? ", " : ""}${warn.length ? `${warn.length} uyarı` : ""}`}
          </p>
          {issues.length > 0 ? (
            <ul className="mt-1 space-y-0.5">
              {issues.map((i) => (
                <li key={i.id} className="truncate text-xs text-slate-300">
                  {i.group === "Piller" ? `${i.title} pili` : i.title}: {i.detail}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-0.5 truncate text-xs text-slate-400">
              Gateway, {items.filter((i) => i.group === "Termometreler").length} termometre,{" "}
              {items.filter((i) => i.group === "Prizler").length} priz ve otomasyon çalışıyor
            </p>
          )}
        </div>
        <span className="text-slate-500">›</span>
      </div>
    </Link>
  );
}
