package com.bluesense.gateway

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import org.json.JSONArray
import org.json.JSONObject

/**
 * Ön plan servisi: termometrelerin BLE yayınlarını dinler, değerleri çözer ve
 * sunucudaki /api/ingest adresine toplu gönderir.
 *
 * Sağlamlık:
 *  - Gönderilemeyen ölçüm bekletilir, bir sonraki turda yeniden denenir.
 *  - Bluetooth kapanıp açılınca tarama kendiliğinden yeniden başlar.
 *  - Tarama dakikada bir tazelenir; bütün tarama işleri TEK sırada ve ekrandan ayrı iş parçacığında yürür.
 *  - Tarama üst üste başlatılamazsa ya da uzun süre hiç yayın gelmezse Bluetooth kapatılıp açılır.
 *  - Kısmi uyanık kilidi: ekran kapalıyken de çalışır (telefon şarjda durur).
 */
class ScannerService : Service() {

    private var scanner: BluetoothLeScanner? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private val main = Handler(Looper.getMainLooper())
    private lateinit var worker: Handler
    private var workerThread: HandlerThread? = null
    /** Tarama başlat/durdur işleri: eski Android'de bu çağrılar saniyelerce bekletebilir, ekranı kilitlemesin. */
    private lateinit var scan: Handler
    private var scanThread: HandlerThread? = null
    @Volatile private var alive = false

    private val channelId = "bluesense_gateway"
    private val sendEveryMs = 30_000L
    private val perSensorMs = 60_000L
    /**
     * Bazı eski Bluetooth yongaları (ör. Samsung J5, Android 6) aynı cihazı bir tarama boyunca yalnızca
     * BİR KEZ bildirir. Sensörleri sürekli okuyabilmek için taramayı sık sık kapatıp açıyoruz.
     */
    private val rescanEveryMs = 60_000L

    // Aşağıdakiler yalnızca "scan" iş parçacığında değişir.
    private var scanFails = 0
    private var lastBtReset = 0L
    private var btResets = 0
    /** Bluetooth'u biz kapattıysak true: kapanınca geri açılır (kullanıcı kapattıysa karışılmaz). */
    @Volatile private var resettingBt = false
    @Volatile private var lastAdAt = 0L

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        Net.init(this)
        workerThread = HandlerThread("bluesense-send").also { it.start() }
        worker = Handler(workerThread!!.looper)
        scanThread = HandlerThread("bluesense-scan").also { it.start() }
        scan = Handler(scanThread!!.looper)
        alive = true
        wakeLock = (getSystemService(Context.POWER_SERVICE) as PowerManager)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "bluesense:gateway")
            .apply { setReferenceCounted(false); acquire() }
        registerReceiver(btReceiver, IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val prefs = getSharedPreferences(Prefs.NAME, Context.MODE_PRIVATE)
        if (prefs.getString(Prefs.TOKEN, "").isNullOrEmpty()) {
            GatewayState.status = "Eşleştirilmedi"
            stopSelf()
            return START_NOT_STICKY
        }
        ensureChannel()
        startForeground(1, buildNotification())
        if (!GatewayState.running) {
            GatewayState.running = true
            lastAdAt = System.currentTimeMillis()
            scheduleScan(0)
            worker.postDelayed(sendTask, 5_000)
            main.postDelayed(notifyTask, 5_000)
        }
        return START_STICKY
    }

    override fun onDestroy() {
        alive = false
        GatewayState.running = false
        GatewayState.scanning = false
        GatewayState.status = "Durduruldu"
        main.removeCallbacksAndMessages(null)
        worker.removeCallbacksAndMessages(null)
        scan.removeCallbacksAndMessages(null)
        scan.post {
            stopScan()
            // Bluetooth'u biz kapatmışken servis durursa kapalı bırakma.
            if (resettingBt) enableBt()
        }
        scanThread?.quitSafely()
        try { unregisterReceiver(btReceiver) } catch (_: Exception) {}
        wakeLock?.let { if (it.isHeld) it.release() }
        workerThread?.quitSafely()
        super.onDestroy()
    }

    // ---------- tarama ----------

    private fun adapter(): BluetoothAdapter? =
        (getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter

    /**
     * Sıradaki tarama turunu kurar. Bekleyen tur varsa onun yerine geçer: aynı anda tek zincir olur.
     * (2.3'te her hata ayrı bir yeniden deneme zinciri açıyordu; zincirler birikip uygulamayı kilitledi.)
     */
    private fun scheduleScan(delayMs: Long) {
        if (!alive) return
        scan.removeCallbacks(scanCycle)
        scan.postDelayed(scanCycle, delayMs)
    }

    private val scanCycle = object : Runnable {
        override fun run() {
            if (!alive) return
            stopScan()
            if (resettingBt) {
                // Kapat-aç yarım kaldıysa tamamla.
                // Bayrağı normalde STATE_ON kaldırır; hâlâ açık görünüyorsa kapanma gecikmiş olabilir, biraz beklenir.
                if (adapter()?.state == BluetoothAdapter.STATE_OFF) enableBt()
                if (adapter()?.isEnabled == true && System.currentTimeMillis() - lastBtReset > 30_000) {
                    resettingBt = false
                } else {
                    scheduleScan(5_000)
                    return
                }
            }
            val now = System.currentTimeMillis()
            if (adapter()?.isEnabled == true && (scanFails >= 3 || now - lastAdAt > SILENT_MS) && resetBluetooth(now)) {
                scheduleScan(5_000)
                return
            }
            scheduleScan(rescanEveryMs) // hata olursa onScanFailed bunu daha erken bir turla değiştirir
            try { Thread.sleep(300) } catch (_: InterruptedException) {}
            if (alive) startScan()
        }
    }

    /** Takılan Bluetooth sistemini kapatıp açar (en fazla 10 dakikada bir). */
    @Suppress("DEPRECATION")
    private fun resetBluetooth(now: Long): Boolean {
        if (lastBtReset != 0L && now - lastBtReset < BT_RESET_GAP_MS) return false
        lastBtReset = now
        val ok = try { adapter()?.disable() == true } catch (e: Exception) { false }
        if (!ok) return false
        resettingBt = true
        btResets++
        scanFails = 0
        lastAdAt = now
        GatewayState.status = "Bluetooth yenileniyor"
        GatewayState.error("Bluetooth takıldı, kapatılıp açılıyor")
        return true
    }

    @Suppress("DEPRECATION")
    private fun enableBt() {
        try { adapter()?.enable() } catch (_: Exception) {}
    }

    private fun startScan() {
        val a = adapter()
        if (a == null || !a.isEnabled) {
            GatewayState.scanning = false
            GatewayState.status = "Bluetooth kapalı"
            return
        }
        scanner = a.bluetoothLeScanner
        if (scanner == null) {
            GatewayState.status = "Bluetooth tarayıcı hazır değil"
            return
        }
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        try {
            scanner?.startScan(null, settings, scanCallback)
            GatewayState.scanning = true
            GatewayState.status = "Sensörler dinleniyor"
        } catch (e: Exception) {
            GatewayState.scanning = false
            GatewayState.status = "Tarama başlatılamadı"
            GatewayState.error("Tarama: ${e.message}")
        }
    }

    private fun stopScan() {
        try { scanner?.stopScan(scanCallback) } catch (_: Exception) {}
        GatewayState.scanning = false
    }

    private val btReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            when (i.getIntExtra(BluetoothAdapter.EXTRA_STATE, -1)) {
                BluetoothAdapter.STATE_ON -> {
                    resettingBt = false
                    scanFails = 0
                    lastAdAt = System.currentTimeMillis()
                    scheduleScan(1_500)
                }
                BluetoothAdapter.STATE_OFF -> {
                    GatewayState.scanning = false
                    GatewayState.status = "Bluetooth kapalı"
                    if (resettingBt) scheduleScan(1_000)
                }
            }
        }
    }

    private val scanCallback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) = handle(result)
        override fun onBatchScanResults(results: MutableList<ScanResult>) = results.forEach { handle(it) }
        override fun onScanFailed(errorCode: Int) {
            GatewayState.scanning = false
            GatewayState.status = "Tarama hatası ($errorCode), yeniden denenecek"
            GatewayState.error("Tarama hata kodu $errorCode")
            if (alive) scan.post {
                scanFails++
                // 3. hatada hemen Bluetooth yenilemesine geç; o da olmazsa dakikada birden sık deneme.
                scheduleScan(if (scanFails == 3) 1_000L else minOf(rescanEveryMs, 15_000L * scanFails))
            }
        }
    }

    private fun handle(result: ScanResult) {
        GatewayState.seenAds++
        lastAdAt = System.currentTimeMillis()
        if (scanFails != 0) scan.post { scanFails = 0 }
        val mac = result.device?.address ?: return
        val record = result.scanRecord
        val parsed = try { Parser.parse(record) } catch (e: Exception) { null }
        recordDiag(mac, result, parsed)
        if (parsed == null) return
        val s = GatewayState.sensor(mac)
        val now = System.currentTimeMillis()
        s.lastSeen = now
        s.rssi = result.rssi
        when (parsed) {
            is Parsed.XiaomiEncrypted -> s.encrypted = true
            is Parsed.Battery -> {
                if (parsed.battery != null) s.battery = parsed.battery
                if (parsed.voltage != null) s.voltage = parsed.voltage
            }
            is Parsed.Reading -> {
                s.encrypted = false
                s.temp = parsed.temp
                s.humidity = parsed.humidity
                if (parsed.battery != null) s.battery = parsed.battery
                if (parsed.voltage != null) s.voltage = parsed.voltage
                s.format = parsed.format
                s.lastReading = now
                if (now - s.lastSent >= perSensorMs - 5_000) s.pending = true
            }
        }
    }

    private fun recordDiag(mac: String, result: ScanResult, parsed: Parsed?) {
        val r = result.scanRecord
        val name = r?.deviceName ?: try { result.device?.name } catch (_: Exception) { null }
        val svc = r?.serviceData
        val mfg = r?.manufacturerSpecificData
        // Ne adı ne verisi olan sıradan cihazları tutma (liste kısa kalsın)
        if (name == null && (svc == null || svc.isEmpty()) && parsed == null) return
        val d = Diag.devices.getOrPut(mac) { Diag.Device(mac) }
        d.name = name ?: d.name
        d.rssi = result.rssi
        d.lastSeen = System.currentTimeMillis()
        d.count++
        svc?.forEach { (uuid, bytes) ->
            val short = uuid.uuid.toString().substring(4, 8)
            d.service[short] = Diag.hex(bytes)
        }
        if (mfg != null && mfg.size() > 0) d.manufacturer = "%04x:".format(mfg.keyAt(0)) + Diag.hex(mfg.valueAt(0), 16)
        d.parsed = when (parsed) {
            is Parsed.Reading -> "${parsed.format} ${parsed.temp}C ${parsed.humidity}%"
            is Parsed.XiaomiEncrypted -> "xiaomi-sifreli"
            is Parsed.Battery -> d.parsed ?: "pil ${parsed.battery ?: "?"}% ${parsed.voltage ?: "?"}mV"
            null -> d.parsed
        }
        if (d.count % 200 == 0) Diag.prune()
    }

    // İlk rapor açılıştan ~30 sn sonra (cihazlar birikmiş olsun), sonra 2 dakikada bir.
    private var lastDiagUpload = System.currentTimeMillis() - 90_000

    /** Tanı listesini birkaç dakikada bir sunucuya gönderir (sorun giderme için). */
    private fun uploadDiag(url: String, token: String) {
        val now = System.currentTimeMillis()
        if (now - lastDiagUpload < 2 * 60_000) return
        lastDiagUpload = now
        val arr = JSONArray()
        Diag.devices.values.sortedByDescending { it.rssi }.take(40).forEach { d ->
            arr.put(JSONObject().apply {
                put("mac", d.mac)
                put("name", d.name ?: JSONObject.NULL)
                put("rssi", d.rssi)
                put("count", d.count)
                put("ago", (now - d.lastSeen) / 1000)
                put("service", JSONObject(d.service as Map<*, *>))
                put("mfg", d.manufacturer ?: JSONObject.NULL)
                put("parsed", d.parsed ?: JSONObject.NULL)
            })
        }
        val body = JSONObject().apply {
            put("app", try { packageManager.getPackageInfo(packageName, 0).versionName } catch (_: Exception) { "?" })
            put("android", Build.VERSION.RELEASE)
            put("model", Build.MODEL)
            put("seenAds", GatewayState.seenAds)
            put("btResets", btResets)
            put("scanFails", scanFails)
            put("scanning", GatewayState.scanning)
            put("status", GatewayState.status)
            put("lastError", GatewayState.lastError ?: JSONObject.NULL)
            getSharedPreferences(Prefs.NAME, Context.MODE_PRIVATE).let { p ->
                val at = p.getLong(Prefs.LAST_CRASH_AT, 0)
                if (at > 0) {
                    put("lastCrashAgoSec", (now - at) / 1000)
                    put("lastCrash", p.getString(Prefs.LAST_CRASH, ""))
                }
            }
            put("devices", arr)
        }
        try {
            Net.request("$url/api/gateway/diag?token=${java.net.URLEncoder.encode(token, "UTF-8")}", "POST", body.toString())
        } catch (_: Exception) {}
    }

    // ---------- gönderim ----------

    private val sendTask = object : Runnable {
        override fun run() {
            try { sendPending() } catch (e: Exception) { GatewayState.error("Gönderim: ${e.message}") }
            worker.postDelayed(this, sendEveryMs)
        }
    }

    private fun sendPending() {
        val prefs = getSharedPreferences(Prefs.NAME, Context.MODE_PRIVATE)
        val url = (prefs.getString(Prefs.URL, Prefs.DEFAULT_URL) ?: Prefs.DEFAULT_URL).trimEnd('/')
        val token = prefs.getString(Prefs.TOKEN, "") ?: ""
        if (token.isEmpty()) return
        uploadDiag(url, token)
        val batch = GatewayState.sensors.values.filter { it.pending && it.temp != null }
        if (batch.isEmpty()) return

        val arr = JSONArray()
        for (s in batch) {
            arr.put(JSONObject().apply {
                put("id", s.mac)
                put("temp", s.temp)
                put("humidity", s.humidity)
                s.battery?.let { put("battery", it) }
                s.voltage?.let { put("voltage", it) }
                put("rssi", s.rssi)
                put("ts", s.lastReading)
            })
        }
        val res = try {
            Net.request("$url/api/ingest?token=${java.net.URLEncoder.encode(token, "UTF-8")}", "POST", arr.toString())
        } catch (e: Exception) {
            GatewayState.sendErrors++
            GatewayState.error(friendly(e))
            return
        }
        if (res.code in 200..299) {
            val now = System.currentTimeMillis()
            batch.forEach { it.pending = false; it.lastSent = now }
            GatewayState.sentOk += batch.size
            GatewayState.lastSendAt = now
            try {
                JSONObject(res.body).optJSONObject("names")?.let {
                    prefs.edit().putString(Prefs.NAMES, it.toString()).apply()
                }
            } catch (_: Exception) {}
        } else {
            GatewayState.sendErrors++
            GatewayState.error(
                when (res.code) {
                    401 -> "Sunucu tokenı kabul etmedi — uygulamayı yeniden eşleştirin"
                    else -> "Sunucu yanıtı: HTTP ${res.code}"
                }
            )
        }
    }

    private fun friendly(e: Exception): String = when (e) {
        is java.net.UnknownHostException -> "İnternet yok ya da sunucu adresi bulunamadı"
        is java.net.SocketTimeoutException -> "Sunucu zamanında cevap vermedi"
        is javax.net.ssl.SSLException -> "Güvenli bağlantı kurulamadı (${e.message})"
        else -> "Gönderilemedi: ${e.message}"
    }

    // ---------- bildirim ----------

    private val notifyTask = object : Runnable {
        override fun run() {
            try {
                (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(1, buildNotification())
            } catch (_: Exception) {}
            main.postDelayed(this, 15_000)
        }
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(
                NotificationChannel(channelId, "BlueSense Gateway", NotificationManager.IMPORTANCE_LOW)
            )
        }
    }

    private fun buildNotification(): Notification {
        val readable = GatewayState.sensors.values.count { it.temp != null && System.currentTimeMillis() - it.lastReading < 10 * 60_000 }
        val title = if (GatewayState.scanning) "$readable sensör okunuyor" else GatewayState.status
        val text = when {
            GatewayState.lastSendAt > 0 -> "Son gönderim ${Ui.ago(GatewayState.lastSendAt)}"
            GatewayState.lastError != null -> GatewayState.lastError!!
            else -> "Sunucuya henüz gönderim yapılmadı"
        }
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0)
        )
        @Suppress("DEPRECATION")
        val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, channelId) else Notification.Builder(this)
        return b.setContentTitle("BlueSense · $title")
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_bluesense)
            .setContentIntent(open)
            .setOngoing(true)
            .build()
    }

    private companion object {
        /** Bu kadar süre hiçbir yayın gelmezse tarama sessizce durmuş sayılır. */
        const val SILENT_MS = 10 * 60_000L
        const val BT_RESET_GAP_MS = 10 * 60_000L
    }
}
