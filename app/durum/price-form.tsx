"use client";

import { useActionState } from "react";
import { setEnergyPriceAction, type FormState } from "../actions";
import { SubmitButton } from "../buttons";

export function PriceForm({ price }: { price: number | null }) {
  const [state, action] = useActionState<FormState, FormData>(setEnergyPriceAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-slate-400">Elektrik birim fiyatı (TL/kWh)</span>
        <input
          name="price"
          inputMode="decimal"
          defaultValue={price !== null ? String(price).replace(".", ",") : ""}
          placeholder="ör. 3,45"
          className="w-36 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-sky-400/60"
        />
      </label>
      <SubmitButton className="rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold text-slate-100 hover:bg-white/15">
        Kaydet
      </SubmitButton>
      {state.error && <p className="w-full text-sm text-red-300">{state.error}</p>}
      {state.ok && <p className="w-full text-sm text-emerald-300">{state.ok}</p>}
      <p className="w-full text-xs text-slate-500">Faturanızdaki kWh başına toplam tutar (vergiler dahil). Boş bırakırsanız sadece kWh gösterilir.</p>
    </form>
  );
}
