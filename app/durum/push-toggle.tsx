"use client";

import { useEffect, useState, useTransition } from "react";
import { removePushSubscriptionAction, savePushSubscriptionAction, sendTestPushAction } from "../actions";

function b64ToUint8(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const s = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

type St = "loading" | "unsupported" | "needs-install" | "denied" | "off" | "on";

/** Bu cihazda telefon bildirimlerini aç/kapat + test bildirimi. */
export function PushToggle({ vapidKey, subscribers }: { vapidKey: string; subscribers: number }) {
  const [st, setSt] = useState<St>("loading");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as unknown as { standalone?: boolean }).standalone === true;
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setSt(ios && !standalone ? "needs-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setSt("denied");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setSt(sub ? "on" : "off");
    })().catch(() => setSt("unsupported"));
  }, []);

  const enable = () =>
    start(async () => {
      setMsg(null);
      try {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") return setSt(perm === "denied" ? "denied" : "off");
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64ToUint8(vapidKey) as BufferSource,
        });
        const r = await savePushSubscriptionAction(JSON.stringify(sub), navigator.userAgent);
        if (!r.ok) return setMsg(r.error ?? "Kaydedilemedi");
        setSt("on");
        const t = await sendTestPushAction();
        setMsg(t.sent ? "Açıldı, test bildirimi gönderildi." : "Açıldı ama test bildirimi gönderilemedi.");
      } catch (e) {
        setMsg(String((e as Error)?.message ?? e));
      }
    });

  const disable = () =>
    start(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await removePushSubscriptionAction(sub.endpoint);
        await sub.unsubscribe().catch(() => {});
      }
      setSt("off");
      setMsg("Bu cihazda bildirimler kapatıldı.");
    });

  const test = () =>
    start(async () => {
      const t = await sendTestPushAction();
      setMsg(t.sent ? `Test bildirimi ${t.sent} cihaza gönderildi.` : "Kayıtlı cihaz yok.");
    });

  const btn = "rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.97] disabled:opacity-50";
  return (
    <div className="space-y-3 text-sm">
      {st === "needs-install" && (
        <p className="text-amber-200">
          iPhone’da bildirim için paneli ana ekrana ekleyin (Safari → Paylaş → Ana Ekrana Ekle) ve oradan açın.
        </p>
      )}
      {st === "unsupported" && <p className="text-slate-400">Bu tarayıcı bildirimleri desteklemiyor.</p>}
      {st === "denied" && (
        <p className="text-amber-200">Bildirim izni reddedilmiş. Telefon ayarlarından BlueSense için bildirimlere izin verin.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {st === "off" && (
          <button onClick={enable} disabled={pending} className={`${btn} bg-sky-400 text-sky-950`}>
            Bu cihazda bildirimleri aç
          </button>
        )}
        {st === "on" && (
          <>
            <span className="rounded-xl bg-emerald-400/15 px-3 py-2.5 font-medium text-emerald-300">Bu cihazda açık</span>
            <button onClick={test} disabled={pending} className={`${btn} bg-white/10 text-slate-100`}>
              Test gönder
            </button>
            <button onClick={disable} disabled={pending} className={`${btn} text-slate-400 hover:text-slate-200`}>
              Kapat
            </button>
          </>
        )}
      </div>
      {msg && <p className="text-slate-300">{msg}</p>}
      <p className="text-xs text-slate-500">Kayıtlı cihaz: {subscribers}</p>
    </div>
  );
}
