"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/lib/session";
import { getPlug, listPlugs, plugState, savePlugs, setPlugTo, slugify, type Plug } from "@/lib/plugs";
import { readSwitch, tuyaReady } from "@/lib/tuya";
import {
  loadAutomation,
  saveRules,
  saveSettings,
  saveSkips,
  type Rule,
} from "@/lib/automation";
import { isDate, isTime } from "@/lib/time";

export type FormState = { error?: string; ok?: string };

const refreshAll = () => {
  revalidatePath("/");
  revalidatePath("/otomasyon");
  revalidatePath("/prizler");
};

// ---------- priz kontrolü ----------

/** Panelden prizi kesin duruma getir ("açık olsun" / "kapalı olsun"). */
export async function setPlugAction(plugId: string, on: boolean) {
  const plug = await getPlug(plugId);
  if (plug && tuyaReady()) {
    try {
      await setPlugTo(plug, on);
      // Tuya durumu ~1 sn gecikmeyle yansıtır; panel yenilendiğinde doğru görünsün.
      await new Promise((r) => setTimeout(r, 1200));
    } catch {
      /* panel yine yenilenir; kart son durumu gösterir */
    }
  }
  refreshAll();
}

// ---------- otomasyon kuralları ----------

export async function saveRuleAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = String(fd.get("id") || "");
  const plugId = String(fd.get("plugId") || "");
  const on = fd.get("action") === "on";
  const time = String(fd.get("time") || "");
  const mode = String(fd.get("mode") || "weekly");
  const once = String(fd.get("once") || "");
  const days = fd
    .getAll("days")
    .map(Number)
    .filter((d) => d >= 1 && d <= 7)
    .sort();

  if (!(await getPlug(plugId))) return { error: "Bir priz seç." };
  if (!isTime(time)) return { error: "Saati seç (ör. 06:30)." };
  if (mode === "once") {
    if (!isDate(once)) return { error: "Tarihi seç." };
  } else if (days.length === 0) {
    return { error: "En az bir gün seç." };
  }

  const { rules } = await loadAutomation();
  const rule: Rule = {
    id: id || crypto.randomUUID().slice(0, 8),
    plugId,
    on,
    time,
    days: mode === "once" ? [] : Array.from(new Set(days)),
    once: mode === "once" ? once : undefined,
    enabled: true,
    updatedAt: Date.now(),
  };
  const next = id ? rules.map((r) => (r.id === id ? rule : r)) : [...rules, rule];
  await saveRules(next);
  refreshAll();
  redirect("/otomasyon");
}

export async function toggleRuleAction(id: string) {
  const { rules } = await loadAutomation();
  await saveRules(
    rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled, updatedAt: Date.now() } : r)),
  );
  refreshAll();
}

export async function deleteRuleAction(id: string) {
  const { rules } = await loadAutomation();
  await saveRules(rules.filter((r) => r.id !== id));
  refreshAll();
}

export async function setPausedAction(paused: boolean) {
  await saveSettings({ paused });
  refreshAll();
}

export async function addSkipAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const date = String(fd.get("date") || "");
  const note = String(fd.get("note") || "").trim().slice(0, 60);
  if (!isDate(date)) return { error: "Tarihi seç." };
  const { skips } = await loadAutomation();
  await saveSkips({ ...skips, [date]: note });
  refreshAll();
  return { ok: "Eklendi" };
}

export async function deleteSkipAction(date: string) {
  const { skips } = await loadAutomation();
  delete skips[date];
  await saveSkips(skips);
  refreshAll();
}

// ---------- priz listesi ----------

export async function savePlugAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const originalId = String(fd.get("originalId") || "");
  const name = String(fd.get("name") || "").trim().slice(0, 40);
  const deviceId = String(fd.get("deviceId") || "").trim();
  const switchCode = String(fd.get("switchCode") || "switch_1").trim() || "switch_1";

  if (!name) return { error: "Prize bir ad ver." };
  if (!/^[A-Za-z0-9]{8,40}$/.test(deviceId)) {
    return { error: "Cihaz kimliği geçersiz görünüyor (Tuya → Devices listesindeki Device ID)." };
  }
  if (!tuyaReady()) return { error: "Tuya anahtarları tanımlı değil." };

  // Kaydetmeden önce bağlantıyı dene: yanlış kimlik sessizce kaydedilmesin.
  try {
    const st = await readSwitch(deviceId, switchCode);
    if (st.on === null) {
      return {
        error: `Priz bulundu ama "${switchCode}" kodu yok. Prizin aç/kapat kodu farklı olabilir (ör. "switch").`,
      };
    }
  } catch (e) {
    return { error: `Tuya bu cihaza ulaşamadı: ${String((e as Error)?.message ?? e)}` };
  }

  const plugs = await listPlugs();
  if (plugs.some((p) => p.deviceId === deviceId && p.id !== originalId)) {
    return { error: "Bu priz zaten listede." };
  }

  let next: Plug[];
  if (originalId) {
    next = plugs.map((p) => (p.id === originalId ? { ...p, name, deviceId, switchCode } : p));
  } else {
    let id = slugify(name);
    for (let i = 2; plugs.some((p) => p.id === id); i++) id = `${slugify(name)}-${i}`;
    next = [...plugs, { id, name, deviceId, switchCode }];
  }
  await savePlugs(next);
  refreshAll();
  redirect("/prizler");
}

export async function deletePlugAction(id: string) {
  const plugs = await listPlugs();
  await savePlugs(plugs.filter((p) => p.id !== id));
  // O prize ait kurallar da gider.
  const { rules } = await loadAutomation();
  await saveRules(rules.filter((r) => r.plugId !== id));
  refreshAll();
}

/** Prizler sayfasındaki "bağlantıyı dene" düğmesi. */
export async function testPlugAction(id: string): Promise<FormState> {
  const plug = await getPlug(id);
  if (!plug) return { error: "Priz bulunamadı" };
  try {
    const st = await plugState(plug);
    return { ok: `${st.online ? "Çevrimiçi" : "Çevrimdışı"} · ${st.on === null ? "durum okunamadı" : st.on ? "açık" : "kapalı"}` };
  } catch (e) {
    return { error: String((e as Error)?.message ?? e) };
  }
}

// ---------- oturum ----------

export async function logoutAction() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}

// ---------- gateway ----------

export async function createPairCodeAction(): Promise<{ code?: string; expiresAt?: number; error?: string }> {
  const { createPairCode } = await import("@/lib/gateway");
  try {
    return createPairCode();
  } catch (e) {
    return { error: String((e as Error)?.message ?? e) };
  }
}
