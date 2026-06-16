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
 * sunucudaki /api/ingest uç noktasına POST eder. MQTT/broker gerekmez.
 */
class ScannerService : Service() {

    private var scanner: BluetoothLeScanner? = null
    private val lastSent = HashMap<String, Long>()
    private var serverUrl = ""
    private var token = ""

    // Xiaomi termometrelerinin yayın yaptığı 16-bit servis UUID'si (0x181A).
    private val serviceUuid = ParcelUuid.fromString("0000181a-0000-1000-8000-00805f9b34fb")

    // Aynı cihaz için en fazla bu aralıkla gönder (sunucuyu yormamak için).
    private val sendIntervalMs = 60_000L

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val prefs = getSharedPreferences(Prefs.NAME, Context.MODE_PRIVATE)
        serverUrl = (prefs.getString(Prefs.URL, "") ?: "").trimEnd('/')
        token = prefs.getString(Prefs.TOKEN, "") ?: ""
        startForegroundNotification()
        startScanning()
        return START_STICKY
    }

    private fun startForegroundNotification() {
        val channelId = "bluesense_gateway"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(channelId, "BlueSense Gateway", NotificationManager.IMPORTANCE_LOW)
            )
        }
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            Notification.Builder(this, channelId)
        else
            Notification.Builder(this)

        val notification = builder
            .setContentTitle("BlueSense Gateway")
            .setContentText("Sensorler dinleniyor")
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .build()
        startForeground(1, notification)
    }

    private fun startScanning() {
        val btManager = getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
        val adapter: BluetoothAdapter? = btManager.adapter
        if (adapter == null || !adapter.isEnabled) {
            stopSelf()
            return
        }
        scanner = adapter.bluetoothLeScanner
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_POWER)
            .build()
        try {
            scanner?.startScan(null, settings, scanCallback)
        } catch (_: Exception) {
        }
    }

    private val scanCallback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) = handle(result)
        override fun onBatchScanResults(results: MutableList<ScanResult>) {
            results.forEach { handle(it) }
        }
    }

    private fun handle(result: ScanResult) {
        val data = result.scanRecord?.getServiceData(serviceUuid) ?: return
        val mac = result.device?.address ?: return
        val reading = parse(data) ?: return

        val now = System.currentTimeMillis()
        if (now - (lastSent[mac] ?: 0L) < sendIntervalMs) return
        lastSent[mac] = now

        post(mac, reading)
    }

    private data class Reading(val temp: Double, val humidity: Double, val battery: Int?)

    /** pvvx "Custom" (LE, 15+ byte) veya atc1441 (BE, 13 byte) formatını çözer. */
    private fun parse(d: ByteArray): Reading? {
        return when {
            d.size >= 15 -> {
                val tRaw = ((d[7].toInt() and 0xff) shl 8) or (d[6].toInt() and 0xff)
                val temp = tRaw.toShort() / 100.0
                val hum = (((d[9].toInt() and 0xff) shl 8) or (d[8].toInt() and 0xff)) / 100.0
                Reading(temp, hum, d[12].toInt() and 0xff)
            }
            d.size >= 13 -> {
                val tRaw = ((d[6].toInt() and 0xff) shl 8) or (d[7].toInt() and 0xff)
                val temp = tRaw.toShort() / 10.0
                val hum = (d[8].toInt() and 0xff).toDouble()
                Reading(temp, hum, d[9].toInt() and 0xff)
            }
            else -> null
        }
    }

    private fun post(mac: String, r: Reading) {
        if (serverUrl.isEmpty() || token.isEmpty()) return
        thread {
            try {
                val conn = URL("$serverUrl/api/ingest?token=$token").openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.setRequestProperty("Content-Type", "application/json")
                conn.doOutput = true
                conn.connectTimeout = 10_000
                conn.readTimeout = 10_000
                val json = JSONObject()
                    .put("id", mac)
                    .put("temp", r.temp)
                    .put("humidity", r.humidity)
                if (r.battery != null) json.put("battery", r.battery)
                conn.outputStream.use { it.write(json.toString().toByteArray()) }
                conn.responseCode
                conn.disconnect()
            } catch (_: Exception) {
                // Sessiz geç; bir sonraki ölçümde tekrar denenir.
            }
        }
    }

    override fun onDestroy() {
        try {
            scanner?.stopScan(scanCallback)
        } catch (_: Exception) {
        }
        super.onDestroy()
    }
}
