"use client";

import { useActionState, useEffect, useRef } from "react";
import { addSkipAction, type FormState } from "../actions";
import { SubmitButton } from "../buttons";

export function SkipForm({ today }: { today: string }) {
  const [state, action] = useActionState<FormState, FormData>(addSkipAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-end">
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-slate-400">Tarih</span>
        <input
          type="date"
          name="date"
          required
          min={today}
          className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-400/60"
        />
      </label>
      <label className="block min-w-0">
        <span className="mb-1.5 block text-xs font-medium text-slate-400">Not</span>
        <input
          type="text"
          name="note"
          maxLength={60}
          placeholder="İzin, bayram…"
          className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-sky-400/60"
        />
      </label>
      <SubmitButton className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:bg-white/15">
        Ekle
      </SubmitButton>
      {state.error && <p className="text-sm sm:col-span-3 text-red-300">{state.error}</p>}
    </form>
  );
}
