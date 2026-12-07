import { batteryHealth, voltText } from "@/lib/store";

/** "pil %100 · 3,01 V · iyi" — yüzde sensörün kendi hesabı, durum voltaja göre (CR2032). */
export function BatteryInfo({ battery, voltage }: { battery?: number; voltage?: number }) {
  const h = batteryHealth(voltage);
  if (typeof battery !== "number" && !h) return null;
  const tone = h?.tone === "bad" ? "text-red-300" : h?.tone === "warn" ? "text-amber-300" : "text-slate-500";
  return (
    <span>
      {typeof battery === "number" && `pil %${Math.round(battery)}`}
      {h && voltage && (
        <span className={tone}>
          {typeof battery === "number" ? " · " : "pil "}
          {voltText(voltage)} · {h.label}
        </span>
      )}
    </span>
  );
}
