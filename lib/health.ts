// Sistem sağlığı: gateway telefonu, termometreler (veri + pil), prizler, otomasyon zamanlayıcısı, sunucu.
// Tek bir listede "yolunda / uyarı / sorun" kararı verir; panel bunu gösterir, tıkırtı değişince bildirim atar.

import { statfsSync, statSync } from "node:fs";
import { SENSOR_ROOMS, roomName } from "./config";
import { kvGet } from "./db";
import { lastHeartbeat, loadAutomation, readLog } from "./automation";
import { lastSnapshot } from "./energy";
import { lastGatewayContact } from "./gateway";
import { listPlugs } from "./plugs";
import { batteryHealth, getLatest, listSensorIds, voltText } from "./store";
import { ago } from "./time";

export type Level = "ok" | "warn" | "bad";

export type HealthItem = {
  /** Kalıcı kimlik (bildirimde durum değişimini izlemek için) */
  id: string;
  group: "Gateway" | "Termometreler" | "Piller" | "Prizler" | "Otomasyon" | "Sunucu";
  title: string;
  level: Level;
  detail: string;
};

const MIN = 60_000;

type DiagReport = {
  ts: number;
  report: { app?: string; android?: string; model?: string; lastCrashAgoSec?: number; lastCrash?: string };
};

export async function computeHealth(now = Date.now()): Promise<HealthItem[]> {
  const items: HealthItem[] = [];

  // --- Gateway telefonu ---
  const contact = lastGatewayContact();
  const diag = kvGet<DiagReport>("bs:gw:diag");
  const app = diag?.report.app ? `uygulama ${diag.report.app}` : "";
  if (!contact) {
    items.push({ id: "gw", group: "Gateway", title: "Gateway telefonu", level: "bad", detail: "Hiç veri gelmedi" });
  } else {
    const age = now - contact.ts;
    items.push({
      id: "gw",
      group: "Gateway",
      title: "Gateway telefonu",
      level: age < 5 * MIN ? "ok" : age < 15 * MIN ? "warn" : "bad",
      detail: `Son veri ${ago(contact.ts, now)}${app ? ` · ${app}` : ""}`,
    });
  }
  const crashAgo = diag?.report.lastCrashAgoSec;
  if (typeof crashAgo === "number" && diag) {
    const crashAt = diag.ts - crashAgo * 1000;
    if (now - crashAt < 24 * 60 * MIN) {
      items.push({
        id: "gw-crash",
        group: "Gateway",
        title: "Gateway uygulaması çöktü",
        level: "warn",
        detail: `${ago(crashAt, now)} · ${(diag.report.lastCrash ?? "").split("\n")[0].slice(0, 120)}`,
      });
    }
  }

  // --- Termometreler ve piller ---
  const ids = Array.from(new Set([...Object.keys(SENSOR_ROOMS), ...(await listSensorIds())]));
  for (const id of ids) {
    const r = await getLatest(id);
    const name = roomName(id);
    if (!r) {
      items.push({ id: `t:${id}`, group: "Termometreler", title: name, level: "bad", detail: "Hiç ölçüm yok" });
      continue;
    }
    const age = now - r.ts;
    items.push({
      id: `t:${id}`,
      group: "Termometreler",
      title: name,
      level: age < 20 * MIN ? "ok" : age < 60 * MIN ? "warn" : "bad",
      detail: `${r.temp.toFixed(1).replace(".", ",")}°C · %${Math.round(r.humidity)} nem · ${ago(r.ts, now)}`,
    });
    const h = batteryHealth(r.voltage);
    const pct = typeof r.battery === "number" ? `%${Math.round(r.battery)}` : "";
    if (h || pct) {
      const level: Level = h ? (h.tone === "bad" ? "bad" : h.tone === "warn" ? "warn" : "ok") : (r.battery ?? 100) < 20 ? "warn" : "ok";
      items.push({
        id: `b:${id}`,
        group: "Piller",
        title: name,
        level,
        detail: [pct, r.voltage ? voltText(r.voltage) : "", h?.label ?? ""].filter(Boolean).join(" · "),
      });
    }
  }

  // --- Prizler ---
  for (const p of await listPlugs().catch(() => [])) {
    const s = lastSnapshot(p.id);
    if (!s) {
      items.push({ id: `p:${p.id}`, group: "Prizler", title: p.name, level: "warn", detail: "Henüz okunmadı" });
      continue;
    }
    const stale = now - s.ts > 10 * MIN;
    const state = s.on === null ? "durum bilinmiyor" : s.on ? "açık" : "kapalı";
    const power = s.watts !== null ? ` · ${s.watts.toLocaleString("tr-TR")} W` : "";
    items.push({
      id: `p:${p.id}`,
      group: "Prizler",
      title: p.name,
      level: s.error ? "bad" : !s.online ? "bad" : stale ? "warn" : "ok",
      detail: s.error
        ? `Okunamadı: ${s.error.slice(0, 80)}`
        : !s.online
          ? `Çevrimdışı · ${ago(s.ts, now)}`
          : `${state}${power}${stale ? ` · son okuma ${ago(s.ts, now)}` : ""}`,
    });
  }

  // --- Otomasyon ---
  try {
    const [{ rules, settings }, beat, log] = await Promise.all([loadAutomation(), lastHeartbeat(), readLog(30)]);
    const active = rules.filter((r) => r.enabled).length;
    const beatAge = beat ? now - beat : null;
    items.push({
      id: "auto-timer",
      group: "Otomasyon",
      title: "Zamanlayıcı",
      level: beatAge !== null && beatAge < 3 * MIN ? "ok" : "bad",
      detail: beat ? `Son sinyal ${ago(beat, now)} · ${active} kural etkin` : "Hiç sinyal gelmedi",
    });
    if (settings.paused) {
      items.push({ id: "auto-paused", group: "Otomasyon", title: "Otomasyon durduruldu", level: "warn", detail: "Kurallar çalışmıyor" });
    }
    const fail = log.find((e) => e.status === "failed" && now - e.ts < 24 * 60 * MIN);
    if (fail) {
      items.push({
        id: "auto-fail",
        group: "Otomasyon",
        title: "Başarısız çalışma",
        level: "warn",
        detail: `${fail.plugName} ${fail.time} ${fail.on ? "aç" : "kapat"} · ${ago(fail.ts, now)} · ${fail.detail.slice(0, 80)}`,
      });
    }
  } catch (e) {
    items.push({ id: "auto-timer", group: "Otomasyon", title: "Zamanlayıcı", level: "bad", detail: String((e as Error)?.message ?? e) });
  }

  // --- Sunucu ---
  try {
    const dbFile = process.env.BLUESENSE_DB || "./data/bluesense.db";
    const fs = statfsSync(dbFile.replace(/[^/\\]+$/, "") || ".");
    const freePct = Math.round((fs.bavail / fs.blocks) * 100);
    const freeGb = (fs.bavail * fs.bsize) / 1024 ** 3;
    const dbMb = statSync(dbFile).size / 1024 ** 2;
    items.push({
      id: "srv-disk",
      group: "Sunucu",
      title: "Disk",
      level: freePct < 10 ? "bad" : freePct < 20 ? "warn" : "ok",
      detail: `%${freePct} boş (${freeGb.toFixed(1).replace(".", ",")} GB) · veritabanı ${dbMb.toFixed(1).replace(".", ",")} MB`,
    });
  } catch {
    /* yerelde/ilk açılışta dosya yoksa geç */
  }

  return items;
}

export function worst(items: HealthItem[]): Level {
  return items.some((i) => i.level === "bad") ? "bad" : items.some((i) => i.level === "warn") ? "warn" : "ok";
}
