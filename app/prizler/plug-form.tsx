"use client";

import Link from "next/link";
import { useActionState } from "react";
import { savePlugAction, testPlugAction, type FormState } from "../actions";
import { SubmitButton } from "../buttons";

type PlugIn = { id: string; name: string; deviceId: string; switchCode: string };

const input =
  "w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-slate-100 outline-none placeholder:text-slate-600 focus:border-sky-400/60";

export function PlugForm({ plug }: { plug?: PlugIn }) {
  const [state, action] = useActionState<FormState, FormData>(savePlugAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="originalId" value={plug?.id ?? ""} />
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-slate-400">Ad</span>
        <input name="name" required maxLength={40} defaultValue={plug?.name} placeholder="Ör. Yatak odası ısıtıcı" className={input} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-slate-400">Tuya cihaz kimliği (Device ID)</span>
        <input
          name="deviceId"
          required
          defaultValue={plug?.deviceId}
          placeholder="bf1234abcd5678efgh"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={`${input} font-mono text-sm`}
        />
      </label>
      <details className="text-sm text-slate-400">
        <summary className="cursor-pointer select-none text-xs text-slate-500">Gelişmiş</summary>
        <label className="mt-3 block">
          <span className="mb-1.5 block text-xs font-medium text-slate-400">Aç/kapat kodu</span>
          <input name="switchCode" defaultValue={plug?.switchCode ?? "switch_1"} className={`${input} font-mono text-sm`} />
          <span className="mt-1 block text-xs text-slate-500">Çoğu prizde switch_1. Çalışmazsa “switch” dene.</span>
        </label>
      </details>
      {state.error && <p className="text-sm text-red-300">{state.error}</p>}
      <div className="flex gap-2">
        <SubmitButton pendingText="Prize bağlanılıyor" className="flex-1 rounded-xl bg-sky-400 py-3 text-sm font-semibold text-sky-950 hover:bg-sky-300">
          {plug ? "Kaydet" : "Prizi ekle"}
        </SubmitButton>
        <Link href="/prizler" className="rounded-xl border border-white/10 px-5 py-3 text-sm text-slate-300 hover:bg-white/5">
          Vazgeç
        </Link>
      </div>
      <p className="text-xs text-slate-500">Kaydetmeden önce prize bağlanılıp denenir; yanlış kimlik kaydedilmez.</p>
    </form>
  );
}

export function TestButton({ id }: { id: string }) {
  const [state, action] = useActionState<FormState, FormData>(testPlugAction.bind(null, id), {});
  return (
    <form action={action} className="flex items-center gap-2">
      <SubmitButton className="rounded-lg px-2.5 py-1 text-slate-300 hover:bg-white/5">Dene</SubmitButton>
      {state.ok && <span className="text-xs text-emerald-300">{state.ok}</span>}
      {state.error && <span className="max-w-40 truncate text-xs text-red-300" title={state.error}>{state.error}</span>}
    </form>
  );
}
