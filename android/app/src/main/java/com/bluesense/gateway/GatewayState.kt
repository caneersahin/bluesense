package com.bluesense.gateway

/** Servis ile ekran arasında paylaşılan canlı durum (aynı süreç). */
object GatewayState {
    class Sensor(val mac: String) {
        @Volatile var temp: Double? = null
        @Volatile var humidity: Double? = null
        @Volatile var battery: Int? = null
        @Volatile var rssi: Int = 0
        @Volatile var format: String = ""
        /** Xiaomi orijinal firmware (şifreli) — değer okunamıyor */
        @Volatile var encrypted = false
        @Volatile var lastSeen = 0L
        /** Okunan son ölçümün zamanı */
        @Volatile var lastReading = 0L
        /** Sunucuya başarıyla giden son ölçümün zamanı */
        @Volatile var lastSent = 0L
        /** Sunucuya gidecek yeni ölçüm var mı */
        @Volatile var pending = false
    }

    val sensors = java.util.concurrent.ConcurrentHashMap<String, Sensor>()

    @Volatile var running = false
    @Volatile var scanning = false
    @Volatile var seenAds = 0L
    @Volatile var sentOk = 0L
    @Volatile var sendErrors = 0L
    @Volatile var lastSendAt = 0L
    @Volatile var lastError: String? = null
    @Volatile var lastErrorAt = 0L
    @Volatile var status = "Durduruldu"

    fun sensor(mac: String): Sensor = sensors.getOrPut(mac) { Sensor(mac) }

    fun error(msg: String) {
        lastError = msg
        lastErrorAt = System.currentTimeMillis()
    }
}
