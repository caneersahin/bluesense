// BlueSense Home — yapılandırma ve sabitler

/** Verilerin saklanacağı pencere (gün). Bundan eskisi otomatik silinir. */
export const RETENTION_DAYS = 30;
export const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;

/**
 * Sensör kimliği (MAC) -> oda adı eşlemesi.
 * Gateway hangi MAC'i gönderiyorsa, normalize edilmiş halini (küçük harf,
 * ':' ve '-' temizlenmiş) anahtar olarak buraya yaz.
 *
 * Örn. gateway "A4:C1:38:12:34:56" gönderiyorsa anahtar "a4c138123456" olur.
 * MAC'leri öğrenince burayı doldur; o zamana kadar gelen veriler ham id ile gösterilir.
 */
export const SENSOR_ROOMS: Record<string, string> = {
  "a4c138b43ae9": "Yatak Odası",
  "a4c1385a6eeb": "Çalışma Odası",
  // 3. sensör pvvx + Custom yapılınca MAC'ini buraya ekle:
  // "a4c138zzzzzz": "Salon",
};

/**
 * NFC/Kestirmeler için kısa slug -> MAC eşlemesi.
 * URL'de Türkçe karakter/boşluk olmasın diye sade slug kullanıyoruz.
 * Örn: /api/oda/yatak  ·  /api/oda/calisma  ·  /api/oda/hepsi
 */
export const ROOM_SLUGS: Record<string, string> = {
  yatak: "a4c138b43ae9",
  calisma: "a4c1385a6eeb",
  // salon: "a4c138zzzzzz",
};

/** Ham bir id/MAC'i tutarlı bir anahtara çevirir. */
export function normalizeId(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** id için oda adını döndürür (eşleme yoksa id'nin kendisi). */
export function roomName(id: string): string {
  return SENSOR_ROOMS[id] ?? id;
}
