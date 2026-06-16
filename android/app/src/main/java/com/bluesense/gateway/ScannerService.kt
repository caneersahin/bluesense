package com.bluesense.gateway

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import android.os.ParcelUuid
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Ön plan servisi: Xiaomi LYWSD03MMC (pvvx/atc firmware) sensörlerinin
 * BLE reklamlarını dinler, sıcaklık/nem/pil değerini çözer ve doğrudan
 * sunucudaki /api/ingest uç noktasına POST eder.
 *
 * Tanı için bildirim çubuğunda canlı sayaç gösterir:
 *   Gor (görülen reklam) / Esl (0x181A servis verisi olan) / Gon (başarılı POST) / Hata
 */
class ScannerService : Service() {

    private var scanner: BluetoothLeScanner? = null
    private val lastSent = HashMap<String, Long>()
    private var serverUrl = ""
    private var token = ""

    private val serviceUuid = ParcelUuid.fromString("0000181a-0000-1000-8000-00805f9b34fb")
    private val sendIntervalMs = 60_000L
    private val channelId = "bluesense_gateway"

    @Volatile private var seen = 0
    @Volatile private var matched = 0
    @Volatile private var okCount = 0
    @Volatile private var errCount = 0
    @Volatile private var lastMsg = "bekleniyor..."
    private var lastNotify = 0L

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val prefs = getSharedPreferences(Prefs.NAME, Context.MODE_PRIVATE)
        serverUrl = (prefs.getString(Prefs.URL, "") ?: "").trimEnd('/')
        token = prefs.getString(Prefs.TOKEN, "") ?: ""
        ensureChannel()
        startForeground(1, buildNotification())
        startScanning()
        return START_STICKY
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(channelId, "BlueSense Gateway", NotificationManager.IMPORTANCE_LOW)
            )
        }
    }

    private fun buildNotification(): Notification {
        @Suppress("DEPRECATION")
        val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            Notification.Builder(this, channelId) else Notification.Builder(this)
        return b
            .setContentTitle("Gor:$seen Esl:$matched Gon:$okCount Hata:$errCount")
            .setContentText(lastMsg)
            .setStyle(Notification.BigTextStyle().bigText(lastMsg))
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setOngoing(true)
            .build()
    }

    private fun refreshNotification(force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (!force && now - lastNotify < 1500) return
        lastNotify = now
        try {
            getSystemService(NotificationManager::class.java).notify(1, buildNotification())
        } catch (_: Exception) {
        }
    }

    private fun startScanning() {
        val adapter: BluetoothAdapter? =
            (getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter
        if (adapter == null || !adapter.isEnabled) {
            lastMsg = "Bluetooth kapali!"; refreshNotification(true); stopSelf(); return
        }
        scanner = adapter.bluetoothLeScanner
        if (scanner == null) {
            lastMsg = "BLE tarayici yok!"; refreshNotification(true); return
        }
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()
        try {
            scanner?.startScan(null, settings, scanCallback)
            lastMsg = "Tarama basladi, sensorler dinleniyor..."
            refreshNotification(true)
        } catch (e: Exception) {
            lastMsg = "startScan hata: ${e.message}"; refreshNotification(true)
        }
    }

    private val scanCallback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) = handle(result)
        override fun onBatchScanResults(results: MutableList<ScanResult>) = results.forEach { handle(it) }
        override fun onScanFailed(errorCode: Int) {
            lastMsg = "Tarama hatasi kodu: $errorCode"; refreshNotification(true)
        }
    }

    private fun handle(result: ScanResult) {
        seen++
        val data = result.scanRecord?.getServiceData(serviceUuid)
        if (data == null) { refreshNotification(); return }
        matched++
        val mac = result.device?.address ?: return
        val reading = parse(data) ?: run { refreshNotification(); return }

        val now = System.currentTimeMillis()
        if (now - (lastSent[mac] ?: 0L) < sendIntervalMs) { refreshNotification(); return }
        lastSent[mac] = now
        post(mac, reading)
    }

    private data class Reading(val temp: Double, val humidity: Double, val battery: Int?)

    private fun parse(d: ByteArray): Reading? = when {
        d.size >= 15 -> {
            val tRaw = ((d[7].toInt() and 0xff) shl 8) or (d[6].toInt() and 0xff)
            Reading(tRaw.toShort() / 100.0, (((d[9].toInt() and 0xff) shl 8) or (d[8].toInt() and 0xff)) / 100.0, d[12].toInt() and 0xff)
        }
        d.size >= 13 -> {
            val tRaw = ((d[6].toInt() and 0xff) shl 8) or (d[7].toInt() and 0xff)
            Reading(tRaw.toShort() / 10.0, (d[8].toInt() and 0xff).toDouble(), d[9].toInt() and 0xff)
        }
        else -> null
    }

    private fun post(mac: String, r: Reading) {
        if (serverUrl.isEmpty() || token.isEmpty()) {
            lastMsg = "URL/token bos!"; refreshNotification(true); return
        }
        thread {
            try {
                val conn = URL("$serverUrl/api/ingest?token=$token").openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.setRequestProperty("Content-Type", "application/json")
                conn.doOutput = true
                conn.connectTimeout = 10_000
                conn.readTimeout = 10_000
                val json = JSONObject().put("id", mac).put("temp", r.temp).put("humidity", r.humidity)
                if (r.battery != null) json.put("battery", r.battery)
                conn.outputStream.use { it.write(json.toString().toByteArray()) }
                val code = conn.responseCode
                conn.disconnect()
                if (code in 200..299) {
                    okCount++; lastMsg = "OK ${"%.1f".format(r.temp)}C ${"%.0f".format(r.humidity)}% ($mac)"
                } else {
                    errCount++; lastMsg = "HTTP $code ($mac)"
                }
            } catch (e: Exception) {
                errCount++; lastMsg = "POST hata: ${e.message}"
            }
            refreshNotification(true)
        }
    }

    override fun onDestroy() {
        try { scanner?.stopScan(scanCallback) } catch (_: Exception) {}
        super.onDestroy()
    }
}
