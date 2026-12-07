package com.bluesense.gateway

import android.bluetooth.le.ScanRecord
import android.os.ParcelUuid

/** Sensör yayınından çıkan sonuç. */
sealed class Parsed {
    /** Okunabilen ölçüm. */
    data class Reading(val temp: Double, val humidity: Double, val battery: Int?, val format: String, val voltage: Int? = null) : Parsed()

    /** Yalnızca pil bilgisi olan paket (BTHome sıcaklık ve pili ayrı paketlerde gönderebilir). Voltaj mV. */
    data class Battery(val battery: Int?, val voltage: Int?) : Parsed()

    /** Xiaomi'nin kendi (şifreli) yayını: değer okunamaz, sensöre pvvx yüklenmeli. */
    object XiaomiEncrypted : Parsed()
}

/**
 * Xiaomi LYWSD03MMC ve benzeri termometrelerin BLE yayınlarını çözer.
 *  - 0x181A: pvvx "Custom" (15+ bayt) ve ATC1441 (13 bayt) biçimleri
 *  - 0xFCD2: BTHome v2 (şifresiz) — pvvx'in BTHome ayarı
 *  - 0xFE95: Xiaomi MiBeacon — orijinal firmware, şifreli → okunamaz
 * Termometre değilse null.
 */
object Parser {
    private val ENV = ParcelUuid.fromString("0000181a-0000-1000-8000-00805f9b34fb")
    private val BTHOME = ParcelUuid.fromString("0000fcd2-0000-1000-8000-00805f9b34fb")
    private val MIBEACON = ParcelUuid.fromString("0000fe95-0000-1000-8000-00805f9b34fb")

    /** Xiaomi termometre ürün kimlikleri (MiBeacon): LYWSD03MMC, MHO-C401, CGG1 vb. */
    private val XIAOMI_THERMO = setOf(0x055B, 0x0387, 0x0347, 0x0B48, 0x16E4, 0x2542)

    fun parse(record: ScanRecord?): Parsed? {
        if (record == null) return null
        record.getServiceData(ENV)?.let { d -> parse181a(d)?.let { return it } }
        record.getServiceData(BTHOME)?.let { d -> parseBtHome(d)?.let { return it } }
        record.getServiceData(MIBEACON)?.let { d ->
            if (d.size >= 4) {
                val product = (d[2].u() or (d[3].u() shl 8))
                if (product in XIAOMI_THERMO) return Parsed.XiaomiEncrypted
            }
        }
        return null
    }

    private fun Byte.u() = toInt() and 0xff

    private fun parse181a(d: ByteArray): Parsed.Reading? = when {
        // pvvx Custom: MAC(6, ters) | temp int16 LE ×0.01 | nem uint16 LE ×0.01 | mV(2) | pil % | sayaç | bayrak
        d.size >= 15 -> {
            val t = ((d[7].u() shl 8) or d[6].u()).toShort() / 100.0
            val h = ((d[9].u() shl 8) or d[8].u()) / 100.0
            valid(t, h, d[12].u(), "pvvx", (d[11].u() shl 8) or d[10].u())
        }
        // ATC1441: MAC(6) | temp int16 BE ×0.1 | nem % | pil % | mV(2) | sayaç
        d.size >= 13 -> {
            val t = ((d[6].u() shl 8) or d[7].u()).toShort() / 10.0
            valid(t, d[8].u().toDouble(), d[9].u(), "atc", (d[10].u() shl 8) or d[11].u())
        }
        else -> null
    }

    /** BTHome v2: ilk bayt cihaz bilgisi (bit0 = şifreli), sonra nesne kimliği + değer dizisi. */
    private fun parseBtHome(d: ByteArray): Parsed? {
        if (d.isEmpty() || d[0].u() and 0x01 != 0) return null // şifreli BTHome okunamaz
        var i = 1
        var temp: Double? = null
        var hum: Double? = null
        var batt: Int? = null
        var mv: Int? = null
        // Nesne kimliği → veri uzunluğu (bayt). Bilinmeyen kimlikte durulur.
        val len = mapOf(
            0x00 to 1, 0x01 to 1, 0x02 to 2, 0x03 to 2, 0x0C to 2, 0x10 to 1, 0x2E to 1,
            0x45 to 2, 0x46 to 1, 0x0A to 3, 0x0B to 3, 0x05 to 3, 0x09 to 1, 0x0D to 2,
        )
        while (i < d.size) {
            val id = d[i].u()
            val n = len[id] ?: break
            if (i + 1 + n > d.size) break
            val b = i + 1
            when (id) {
                0x01 -> batt = d[b].u()
                0x02 -> temp = ((d[b + 1].u() shl 8) or d[b].u()).toShort() / 100.0
                0x45 -> temp = ((d[b + 1].u() shl 8) or d[b].u()).toShort() / 10.0
                0x03 -> hum = ((d[b + 1].u() shl 8) or d[b].u()) / 100.0
                0x2E -> hum = d[b].u().toDouble()
                0x0C -> mv = (d[b + 1].u() shl 8) or d[b].u() // ×0.001 V → mV
            }
            i += 1 + n
        }
        val t = temp
        val h = hum
        if (t == null || h == null) {
            return if (batt != null || mv != null) Parsed.Battery(batt?.takeIf { it in 0..100 }, mv?.takeIf { it in 1500..4000 }) else null
        }
        return valid(t, h, batt, "bthome", mv)
    }

    private fun valid(t: Double, h: Double, batt: Int?, fmt: String, mv: Int? = null): Parsed.Reading? {
        if (t < -40 || t > 85 || h < 0 || h > 100) return null
        return Parsed.Reading(t, h, batt?.takeIf { it in 0..100 }, fmt, mv?.takeIf { it in 1500..4000 })
    }
}
