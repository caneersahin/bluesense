"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { setPlugAction } from "./actions";

/** Yanıt hiç gelmezse göstergenin takılı kalmaması için üst sınır. */
const MAX_WAIT_MS = 15_000;

function usePlugCommand(plugId: string) {
  const router = useRouter();
  const [busy, setBusy] = useState<boolean | null>(null); // gönderilen hedef durum
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function send(on: boolean) {
    if (busy !== null) return;
    setBusy(on);
    setError(null);
    const timeout = new Promise<{ ok: false; error: string }>((r) =>
      setTimeout(() => r({ ok: false, error: "Yanıt gecikti, durum birazdan güncellenir" }), MAX_WAIT_MS),
    );
    let res: { ok: boolean; error?: string };
    try {
      res = await Promise.race([setPlugAction(plugId, on), timeout]);
    } catch (e) {
      res = { ok: false, error: String((e as Error)?.message ?? e) };
    }
    if (!alive.current) return;
    if (res.ok) setOptimistic(on);
    else setError(res.error ?? "Komut gönderilemedi");
    setBusy(null);
    // Gerçek durumu arka planda tazele; gösterge buna bağlı değil.
    startTransition(() => router.refresh());
  }

  return { busy, optimistic, setOptimistic, error, send };
}

const Ring = () => (
  <span
    aria-hidden
    className="pointer-events-none absolute -inset-1 animate-spin rounded-[inherit] border-[3px] border-current border-r-transparent border-t-transparent opacity-80"
  />
);

/** Yuvarlak aç/kapat düğmesi: basınca tüm düğmenin çevresinde dönen halka çıkar. */
export function PlugToggle({ plugId, name, on, ts }: { plugId: string; name: string; on: boolean; ts: number }) {
  const { busy, optimistic, setOptimistic, error, send } = usePlugCommand(plugId);
  // Sunucudan taze durum (yeni okuma zamanı) gelince iyimser değeri bırak.
  useEffect(() => setOptimistic(null), [on, ts, setOptimistic]);
  const shown = optimistic ?? on;
  const pending = busy !== null;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={() => send(!shown)}
        disabled={pending}
        aria-busy={pending}
        aria-label={shown ? `${name} kapat` : `${name} aç`}
        className={`relative inline-flex h-20 w-20 items-center justify-center rounded-full border text-sm font-semibold transition active:scale-[0.97] ${
          shown
            ? "border-emerald-300/40 bg-emerald-400 text-emerald-950 shadow-[0_0_40px_-6px_rgba(52,211,153,0.7)]"
            : "border-white/10 bg-white/[0.06] text-slate-300 hover:bg-white/10"
        } ${pending ? "cursor-wait" : ""}`}
      >
        {pending && <Ring />}
        <svg
          viewBox="0 0 24 24"
          className={`h-8 w-8 transition-opacity ${pending ? "opacity-40" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M12 3v8" />
          <path d="M6.3 6.3a8 8 0 1 0 11.4 0" />
        </svg>
      </button>
      {error && <p className="max-w-24 text-center text-[11px] leading-tight text-red-300/80">{error}</p>}
    </div>
  );
}

/** Durum bilinmiyorken gösterilen ayrı Aç / Kapat düğmeleri. */
export function PlugOnOff({ plugId }: { plugId: string }) {
  const { busy, error, send } = usePlugCommand(plugId);
  const pending = busy !== null;
  const btn = (on: boolean, label: string, cls: string) => (
    <button
      type="button"
      onClick={() => send(on)}
      disabled={pending}
      aria-busy={busy === on}
      className={`relative inline-flex w-20 items-center justify-center rounded-xl py-2 text-sm font-semibold transition active:scale-[0.97] disabled:opacity-60 ${cls}`}
    >
      {busy === on && (
        <span aria-hidden className="absolute inset-0 flex items-center justify-center">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
        </span>
      )}
      <span className={busy === on ? "invisible" : ""}>{label}</span>
    </button>
  );
  return (
    <div className="flex flex-col gap-2">
      {btn(true, "Aç", "bg-emerald-400/90 text-emerald-950")}
      {btn(false, "Kapat", "bg-white/10 text-slate-100")}
      {error && <p className="max-w-20 text-center text-[11px] leading-tight text-red-300/80">{error}</p>}
    </div>
  );
}
