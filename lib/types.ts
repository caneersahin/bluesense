// BlueSense Home — paylaşılan tipler

/** Tek bir sensör ölçümü (sıcaklık/nem ölçer) */
export type SensorReading = {
  /** Normalize edilmiş sensör kimliği (MAC, küçük harf, yalnızca harf+rakam) */
  id: string;
  /** Oda adı (config'teki eşlemeden; yoksa id'nin kendisi) */
  name: string;
  /** Sıcaklık °C */
  temp: number;
  /** Bağıl nem % */
  humidity: number;
  /** Pil seviyesi % (varsa) */
  battery?: number;
  /** Pil voltajı, milivolt (varsa). Yüzdeden daha anlamlı: CR2032 ~3,2 V yeni, 2,7 V altı değiştir. */
  voltage?: number;
  /** Sinyal gücü dBm (varsa) */
  rssi?: number;
  /** Ölçüm zamanı (epoch ms) */
  ts: number;
};

/** Tuya akıllı priz durumu */
export type PlugState = {
  /** Cihaz çevrimiçi mi */
  online: boolean;
  /** Açık mı? Bilinmiyorsa null */
  on: boolean | null;
  /** Tuya'dan dönen ham status dizisi (teşhis için) */
  raw?: unknown;
  /** Durumun okunma zamanı (epoch ms) */
  ts: number;
};
