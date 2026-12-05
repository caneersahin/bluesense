import { Redis } from "@upstash/redis";
import { RETENTION_MS } from "./config";
import type { SensorReading } from "./types";

let _redis: Redis | null = null;

/**
 * Devre kesici: veritabanına ağ düzeyinde ulaşılamazsa (adres yok, bağlantı koptu)
 * sonraki DOWN_MS boyunca hiç denenmez, çağrılar anında hata verir. Böylece
 * veritabanı çökünce sayfalar saniyelerce beklemez, hemen açılır.
 */
const DOWN_MS = 30_000;
let downUntil = 0;

function isNetworkError(e: unknown): boolean {
  const msg = String((e as Error)?.message ?? e);
  return /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|network/i.test(msg);
}

/** Upstash REST istemcisi (tembel başlatma; env yoksa ilk kullanımda hata verir). */
export function redis(): Redis {
  if (!_redis) {
    // Varsayılan: 5 tekrar, artan bekleme (~4 sn). Panel için çok uzun: 1 kısa tekrar.
    const client = Redis.fromEnv({ retry: { retries: 1, backoff: () => 100 } });
    _redis = new Proxy(client, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value !== "function") return value;
        return (...args: unknown[]) => {
          if (Date.now() < downUntil) {
            return Promise.reject(new Error("Veritabanına ulaşılamıyor (kısa süre sonra tekrar denenecek)"));
          }
          const out = value.apply(target, args);
          if (out && typeof (out as Promise<unknown>).catch === "function") {
            return (out as Promise<unknown>).catch((e: unknown) => {
              if (isNetworkError(e)) downUntil = Date.now() + DOWN_MS;
              throw e;
            });
          }
          return out;
        };
      },
    });
  }
  return _redis;
}

/** Env tanımlı mı? Panelin "yapılandırılmadı" durumunu göstermesi için. */
export function redisConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
  );
}

const histKey = (id: string) => `bs:hist:${id}`;
const latestKey = (id: string) => `bs:latest:${id}`;
const SENSOR_SET = "bs:sensors";
// Anahtarların kendi son kullanımı: saklama penceresi + 1 gün pay.
const EXPIRE_SEC = Math.ceil(RETENTION_MS / 1000) + 86_400;

/** Bir ölçümü kaydeder ve 30 günden eski geçmişi otomatik budar. */
export async function saveReading(r: SensorReading): Promise<void> {
  const db = redis();
  const cutoff = Date.now() - RETENTION_MS;
  await Promise.all([
    db.zadd(histKey(r.id), { score: r.ts, member: r }),
    db.set(latestKey(r.id), r, { ex: EXPIRE_SEC }),
    db.sadd(SENSOR_SET, r.id),
  ]);
  await Promise.all([
    db.zremrangebyscore(histKey(r.id), 0, cutoff), // eski kayıtları sil
    db.expire(histKey(r.id), EXPIRE_SEC), // terk edilen sensör eninde sonunda temizlensin
  ]);
}

/** Bir sensörün son ölçümü. */
export async function getLatest(id: string): Promise<SensorReading | null> {
  return (await redis().get<SensorReading>(latestKey(id))) ?? null;
}

/** Bir sensörün belirtilen andan bugüne geçmişi (zamana göre sıralı). */
export async function getHistory(
  id: string,
  sinceMs: number,
): Promise<SensorReading[]> {
  const res = await redis().zrange(histKey(id), sinceMs, "+inf", {
    byScore: true,
  });
  return (res as SensorReading[]) ?? [];
}

/** Şimdiye dek veri görülmüş tüm sensör kimlikleri. */
export async function listSensorIds(): Promise<string[]> {
  return (await redis().smembers(SENSOR_SET)) ?? [];
}
