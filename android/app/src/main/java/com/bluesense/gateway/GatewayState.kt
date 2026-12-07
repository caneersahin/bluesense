package com.bluesense.gateway

/** Servis ile ekran arasında paylaşılan canlı durum (aynı süreç). */
object GatewayState {
    class Sensor(val mac: String) {
        @Volatile var temp: Double? = null
        @Volatile var humidity: Double? = null
        @Volatile var battery: Int? = null
        /** Pil voltajı (mV) */
        @Volatile var voltage: Int? = null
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

/** Tanı: yakında görülen Bluetooth cihazları (ad, sinyal, yayın türleri, ham veri). */
object Diag {
    class Device(val mac: String) {
        @Volatile var name: String? = null
        @Volatile var rssi: Int = 0
        @Volatile var lastSeen = 0L
        @Volatile var count = 0
        /** Hizmet verisi UUID (kısa) → ham veri hex */
        val service = java.util.concurrent.ConcurrentHashMap<String, String>()
        @Volatile var manufacturer: String? = null
        @Volatile var parsed: String? = null
    }

    val devices = java.util.concurrent.ConcurrentHashMap<String, Device>()

    fun hex(b: ByteArray?, max: Int = 32): String =
        b?.take(max)?.joinToString("") { String.format("%02x", it) } ?: ""

    /** Termometreye benzeyen cihaz mı (ad ya da yayın türünden)? */
    fun Device.looksLikeThermometer(): Boolean {
        val n = name?.uppercase() ?: ""
        return n.startsWith("ATC") || n.startsWith("LYWSD") || n.startsWith("MHO") || n.startsWith("CGG") ||
            n.startsWith("PVVX") || service.keys.any { it == "181a" || it == "fcd2" || it == "fe95" }
    }

    fun prune() {
        val cutoff = System.currentTimeMillis() - 10 * 60_000
        // Not: Collection.removeIf Android 7+ (API 24); Android 6 için iteratörle siliyoruz.
        val it = devices.entries.iterator()
        while (it.hasNext()) if (it.next().value.lastSeen < cutoff) it.remove()
        if (devices.size > 150) {
            devices.values.sortedBy { it.lastSeen }.take(devices.size - 150).forEach { devices.remove(it.mac) }
        }
    }
}
