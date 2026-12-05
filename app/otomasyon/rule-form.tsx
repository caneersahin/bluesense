"use client";

import Link from "next/link";
import { useActionState, useState, useSyncExternalStore } from "react";
import { saveRuleAction, type FormState } from "../actions";
import { SubmitButton } from "../buttons";

type PlugOpt = { id: string; name: string };
type RuleIn = {
  id: string;
  plugId: string;
  on: boolean;
  time: string;
  days: number[];
  once?: string;
};

const DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const PRESETS: { label: string; days: number[] }[] = [
  { label: "Hafta içi", days: [1, 2, 3, 4, 5] },
  { label: "Hafta sonu", days: [6, 7] },
  { label: "Her gün", days: [1, 2, 3, 4, 5, 6, 7] },
];

export function RuleForm({ plugs, rule, today }: { plugs: PlugOpt[]; rule?: RuleIn; today: string }) {
  const [state, action] = useActionState<FormState, FormData>(saveRuleAction, {});
  // Sayfa etkileşime hazır olmadan (yavaş telefon) kaydedilirse seçimler tutmamış olabilir: o ana dek kilitli.
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [mode, setMode] = useState<"weekly" | "once">(rule?.once ? "once" : "weekly");
  const [on, setOn] = useState(rule ? rule.on : true);
  const [days, setDays] = useState<number[]>(rule?.days?.length ? rule.days : [1, 2, 3, 4, 5]);

  const toggleDay = (d: number) =>
    setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()));
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="id" value={rule?.id ?? ""} />
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="action" value={on ? "on" : "off"} />
      {mode === "weekly" && days.map((d) => <input key={d} type="hidden" name="days" value={d} />)}

      {/* Ne yapılsın */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-black/30 p-1">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            onClick={() => setOn(v)}
            className={`rounded-xl py-2.5 text-sm font-semibold transition ${
              on === v
                ? v
                  ? "bg-emerald-400 text-emerald-950"
                  : "bg-slate-200 text-slate-900"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {v ? "Aç" : "Kapat"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-400">Priz</span>
          <select
            name="plugId"
            defaultValue={rule?.plugId ?? plugs[0]?.id}
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-slate-100 outline-none focus:border-sky-400/60"
          >
            {plugs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-400">Saat</span>
          <input
            type="time"
            name="time"
            required
            defaultValue={rule?.time ?? "06:30"}
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-lg tabular-nums text-slate-100 outline-none focus:border-sky-400/60"
          />
        </label>
      </div>

      {/* Ne zaman */}
      <div>
        <div className="mb-2 flex gap-4 text-sm">
          {(["weekly", "once"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`border-b-2 pb-1 font-medium transition ${
                mode === m ? "border-sky-400 text-white" : "border-transparent text-slate-500 hover:text-slate-300"
              }`}
            >
              {m === "weekly" ? "Her hafta" : "Tek seferlik"}
            </button>
          ))}
        </div>

        {mode === "weekly" ? (
          <>
            <div className="grid grid-cols-7 gap-1.5">
              {DAYS.map((label, i) => {
                const d = i + 1;
                const sel = days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDay(d)}
                    aria-pressed={sel}
                    className={`rounded-xl py-2.5 text-xs font-semibold transition ${
                      sel ? "bg-sky-400 text-sky-950" : "bg-white/[0.06] text-slate-400 hover:bg-white/10"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setDays(p.days)}
                  className={`rounded-full border px-3 py-1 text-xs transition ${
                    same(days, p.days)
                      ? "border-sky-400/50 bg-sky-400/10 text-sky-200"
                      : "border-white/10 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <input
            type="date"
            name="once"
            min={today}
            defaultValue={rule?.once ?? today}
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-slate-100 outline-none focus:border-sky-400/60"
          />
        )}
      </div>

      {state.error && <p className="text-sm text-red-300">{state.error}</p>}

      <div className="flex gap-2">
        <SubmitButton disabled={!ready} pendingText="Kaydediliyor" className="flex-1 rounded-xl bg-sky-400 py-3 text-sm font-semibold text-sky-950 hover:bg-sky-300">
          {rule ? "Kaydet" : "Kuralı ekle"}
        </SubmitButton>
        <Link href="/otomasyon" className="rounded-xl border border-white/10 px-5 py-3 text-sm text-slate-300 hover:bg-white/5">
          Vazgeç
        </Link>
      </div>
    </form>
  );
}
