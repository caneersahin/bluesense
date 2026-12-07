"use client";

import { useActionState, useEffect, useState } from "react";
import { createPairCodeAction } from "../actions";
import { SubmitButton } from "../buttons";

type State = { code?: string; expiresAt?: number; error?: string };

/** "Eşleştirme kodu al" — telefondaki gateway uygulamasına yazılacak 6 haneli kod. */
export function PairCode() {
  const [state, action] = useActionState<State, FormData>(createPairCodeAction, {});
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!state.expiresAt) return;
    const tick = () => setLeft(Math.max(0, Math.round((state.expiresAt! - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [state.expiresAt]);

  return (
    <form action={action} className="space-y-3">
      {state.code && left > 0 ? (
        <div className="rounded-2xl bg-black/30 py-4 text-center">
          <p className="font-mono text-4xl font-semibold tracking-[0.35em] text-white">{state.code}</p>
          <p className="mt-1 text-xs text-slate-400">
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} dakika geçerli · tek kullanımlık
          </p>
        </div>
      ) : state.code ? (
        <p className="text-sm text-amber-200">Kodun süresi doldu, yeni kod alın.</p>
      ) : null}
      {state.error && <p className="text-sm text-red-300">{state.error}</p>}
      <SubmitButton className="w-full rounded-xl bg-sky-400 py-3 text-sm font-semibold text-sky-950 hover:bg-sky-300">
        {state.code ? "Yeni kod al" : "Eşleştirme kodu al"}
      </SubmitButton>
    </form>
  );
}
