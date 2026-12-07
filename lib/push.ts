// Telefon bildirimleri (Web Push). Panel ana ekrana eklenmiş web uygulaması olduğu için iPhone'da
// (iOS 16.4+) ve Android'de doğrudan bildirim alabilir; ayrı uygulama gerekmez.
// VAPID anahtarları ilk kullanımda üretilip veri deposunda saklanır (ortam değişkeni gerekmez).

import webpush, { type PushSubscription } from "web-push";
import { kvGet, kvSet } from "./db";
import { PUBLIC_URL } from "./gateway";

type Vapid = { publicKey: string; privateKey: string };
type StoredSub = PushSubscription & { addedAt: number; ua?: string };

const VAPID = "bs:push:vapid";
const SUBS = "bs:push:subs";

function vapid(): Vapid {
  let v = kvGet<Vapid>(VAPID);
  if (!v) {
    v = webpush.generateVAPIDKeys();
    kvSet(VAPID, v);
  }
  return v;
}

export function vapidPublicKey(): string {
  return vapid().publicKey;
}

export function listSubscriptions(): StoredSub[] {
  return kvGet<StoredSub[]>(SUBS) ?? [];
}

export function addSubscription(sub: PushSubscription, ua?: string): void {
  const subs = listSubscriptions().filter((s) => s.endpoint !== sub.endpoint);
  subs.push({ ...sub, addedAt: Date.now(), ua: ua?.slice(0, 120) });
  kvSet(SUBS, subs);
}

export function removeSubscription(endpoint: string): void {
  kvSet(SUBS, listSubscriptions().filter((s) => s.endpoint !== endpoint));
}

export type PushMessage = { title: string; body: string; url?: string; tag?: string };

/** Bütün abonelere gönderir; geçersizleşen abonelikleri temizler. Gönderilen sayısını döner. */
export async function sendPush(msg: PushMessage): Promise<number> {
  const v = vapid();
  webpush.setVapidDetails(PUBLIC_URL, v.publicKey, v.privateKey);
  const subs = listSubscriptions();
  let sent = 0;
  const dead: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(s, JSON.stringify({ ...msg, url: msg.url ?? "/durum" }), { TTL: 6 * 3600 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.endpoint);
      }
    }),
  );
  if (dead.length) kvSet(SUBS, listSubscriptions().filter((s) => !dead.includes(s.endpoint)));
  return sent;
}
