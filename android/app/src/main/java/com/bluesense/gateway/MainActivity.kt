package com.bluesense.gateway

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import org.json.JSONObject
import kotlin.concurrent.thread

/**
 * Ana ekran: eşleştirme, telefon ayarlarının kontrolü, sensör listesi, güncelleme.
 * Arayüz kodla kurulur (Android 6 uyumlu, ek kütüphane yok) ve saniyede bir tazelenir.
 */
class MainActivity : Activity() {
    private lateinit var root: LinearLayout
    private val handler = Handler(Looper.getMainLooper())
    private var update: JSONObject? = null
    private var pairing = false
    private var pairError: String? = null
    private var codeDraft = ""

    private val prefs by lazy { getSharedPreferences(Prefs.NAME, Context.MODE_PRIVATE) }
    private val paired get() = !prefs.getString(Prefs.TOKEN, "").isNullOrEmpty()
    private val serverUrl get() = (prefs.getString(Prefs.URL, Prefs.DEFAULT_URL) ?: Prefs.DEFAULT_URL).trimEnd('/')

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Net.init(this)
        window.statusBarColor = Ui.BG
        if (Build.VERSION.SDK_INT >= 23) window.decorView.systemUiVisibility = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val p = Ui.dp(this@MainActivity, 16)
            setPadding(p, p, p, Ui.dp(this@MainActivity, 32))
        }
        setContentView(ScrollView(this).apply { setBackgroundColor(Ui.BG); addView(root) })

        // Eski sürümden kalan Vercel adresini yeni sunucuya çevir.
        val oldUrl = prefs.getString(Prefs.URL, "") ?: ""
        if (oldUrl.isEmpty() || oldUrl.contains("vercel.app")) prefs.edit().putString(Prefs.URL, Prefs.DEFAULT_URL).apply()

        // Eşleştirilmişse ve kullanıcı durdurmadıysa otomatik başlat.
        if (paired && !prefs.getBoolean(Prefs.STOPPED, false) && !GatewayState.running) startGateway()
    }

    override fun onResume() {
        super.onResume()
        render()
        handler.postDelayed(tick, 1000)
        checkUpdate()
    }

    override fun onPause() {
        handler.removeCallbacks(tick)
        super.onPause()
    }

    private val tick = object : Runnable {
        override fun run() {
            render()
            handler.postDelayed(this, 1000)
        }
    }

    // ---------- işlemler ----------

    private fun startGateway() {
        prefs.edit().putBoolean(Prefs.STOPPED, false).apply()
        if (!hasLocationPermission()) requestLocationPermission()
        startService(Intent(this, ScannerService::class.java))
    }

    private fun stopGateway() {
        prefs.edit().putBoolean(Prefs.STOPPED, true).apply()
        stopService(Intent(this, ScannerService::class.java))
    }

    private fun pair(code: String) {
        if (!Regex("^\\d{6}$").matches(code)) {
            pairError = "6 haneli kodu girin"; render(); return
        }
        pairing = true; pairError = null; render()
        thread {
            val err = try {
                val res = Net.request("${Prefs.DEFAULT_URL}/api/gateway/pair", "POST", JSONObject().put("code", code).toString())
                val body = try { JSONObject(res.body) } catch (_: Exception) { JSONObject() }
                if (res.code == 200 && body.optString("token").isNotEmpty()) {
                    prefs.edit()
                        .putString(Prefs.TOKEN, body.getString("token"))
                        .putString(Prefs.URL, body.optString("url", Prefs.DEFAULT_URL))
                        .apply()
                    null
                } else body.optString("error", "Kod kabul edilmedi (HTTP ${res.code})")
            } catch (e: Exception) {
                "Sunucuya ulaşılamadı: ${e.message}"
            }
            runOnUiThread {
                pairing = false; pairError = err
                if (err == null) { codeDraft = ""; startGateway() }
                render()
                if (err == null) { handler.removeCallbacks(tick); handler.postDelayed(tick, 1000) }
            }
        }
    }

    private fun checkUpdate() {
        thread {
            try {
                val res = Net.request("$serverUrl/api/gateway/version")
                if (res.code == 200) {
                    val j = JSONObject(res.body)
                    val current = currentVersionCode()
                    runOnUiThread { update = if (j.optInt("versionCode", 0) > current) j else null; render() }
                }
            } catch (_: Exception) {}
        }
    }

    @Suppress("DEPRECATION")
    private fun currentVersionCode(): Int = packageManager.getPackageInfo(packageName, 0).versionCode
    private fun currentVersionName(): String = packageManager.getPackageInfo(packageName, 0).versionName ?: "?"

    // ---------- telefon durumu ----------

    private fun bluetoothOn(): Boolean =
        (getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter?.isEnabled == true

    private fun hasLocationPermission(): Boolean =
        Build.VERSION.SDK_INT < 23 || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun requestLocationPermission() {
        if (Build.VERSION.SDK_INT >= 23) requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION), 1)
    }

    private fun locationOn(): Boolean {
        val lm = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        return try {
            lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
        } catch (_: Exception) { false }
    }

    private fun batteryExempt(): Boolean =
        Build.VERSION.SDK_INT < 23 || (getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(packageName)

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        // İzin yeni verildiyse taramayı tazele
        if (GatewayState.running) startService(Intent(this, ScannerService::class.java))
        render()
    }

    // ---------- çizim ----------

    private fun names(): JSONObject = try { JSONObject(prefs.getString(Prefs.NAMES, "{}")) } catch (_: Exception) { JSONObject() }

    private fun render() {
        val c = this
        root.removeAllViews()

        // Başlık
        root.addView(LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(ImageView(c).apply {
                setImageResource(R.mipmap.ic_launcher)
                layoutParams = LinearLayout.LayoutParams(Ui.dp(c, 44), Ui.dp(c, 44)).apply { rightMargin = Ui.dp(c, 12) }
            })
            addView(LinearLayout(c).apply {
                orientation = LinearLayout.VERTICAL
                addView(Ui.text(c, "BlueSense Gateway", 21f, Ui.TEXT, true))
                addView(Ui.text(c, "Sürüm ${currentVersionName()} · odalardaki termometreleri sunucuya iletir", 12.5f, Ui.MUTED))
            })
        })

        // Güncelleme
        update?.let { u ->
            root.addView(Ui.card(c).apply {
                background = Ui.rounded(0xFFE0F2FE.toInt(), Ui.dp(c, 18).toFloat())
                addView(Ui.text(c, "Yeni sürüm var: ${u.optString("versionName")}", 16f, Ui.TEXT, true))
                addView(Ui.text(c, "İndirdikten sonra bildirime dokunup kurun. Ayarlarınız korunur.", 13f, Ui.MUTED))
                addView(Ui.button(c, "Güncellemeyi indir") {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u.optString("apkUrl"))))
                }.apply { (layoutParams as? LinearLayout.LayoutParams)?.topMargin = Ui.dp(c, 10) })
            })
        }

        if (!paired) {
            renderPairing()
        } else {
            renderStatus()
            renderSensors()
            renderNearby()
            renderFooter()
        }
    }

    private fun renderPairing() {
        val c = this
        root.addView(Ui.title(c, "Kurulum"))
        root.addView(Ui.card(c).apply {
            addView(Ui.text(c, "Sunucuya bağlayın", 17f, Ui.TEXT, true))
            addView(Ui.text(c, "Panelde (bluesense.canersahin.com) Ev → Odalar → Gateway sayfasında “Eşleştirme kodu al”a dokunun ve 6 haneli kodu buraya yazın.", 13.5f, Ui.MUTED).apply {
                setPadding(0, Ui.dp(c, 6), 0, Ui.dp(c, 10))
            })
            val input = EditText(c).apply {
                hint = "000000"
                setText(codeDraft)
                setSelection(codeDraft.length)
                inputType = InputType.TYPE_CLASS_NUMBER
                textSize = 26f
                letterSpacing = 0.4f
                gravity = Gravity.CENTER
                filters = arrayOf(android.text.InputFilter.LengthFilter(6))
                addTextChangedListener(object : android.text.TextWatcher {
                    override fun afterTextChanged(s: android.text.Editable?) { codeDraft = s?.toString() ?: "" }
                    override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
                    override fun onTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
                })
            }
            addView(input)
            if (pairError != null) addView(Ui.text(c, pairError!!, 13.5f, Ui.BAD).apply { setPadding(0, Ui.dp(c, 6), 0, 0) })
            addView(Ui.button(c, if (pairing) "Bağlanıyor…" else "Bağla") { if (!pairing) pair(codeDraft.trim()) }.apply {
                isEnabled = !pairing
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = Ui.dp(c, 12) }
            })
        })
        // Kod alanı her saniye yeniden çizildiğinde odak kaybolmasın: eşleştirme ekranında tazelemeyi durdur.
        handler.removeCallbacks(tick)
    }

    private fun renderStatus() {
        val c = this
        root.addView(Ui.title(c, "Durum"))
        root.addView(Ui.card(c).apply {
            val running = GatewayState.running
            addView(Ui.text(c, if (running) GatewayState.status else "Durduruldu", 17f, if (running && GatewayState.scanning) Ui.OK else Ui.WARN, true))
            addView(Ui.checkRow(c, bluetoothOn(), "Bluetooth açık", null,
                if (bluetoothOn()) null else Ui.smallButton(c, "Aç") { startActivity(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)) }))
            addView(Ui.checkRow(c, hasLocationPermission(), "Konum izni", "Android, Bluetooth taraması için ister",
                if (hasLocationPermission()) null else Ui.smallButton(c, "İzin ver") { requestLocationPermission() }))
            addView(Ui.checkRow(c, locationOn(), "Konum (GPS) açık", if (locationOn()) null else "Kapalıyken sensörler görünmez",
                if (locationOn()) null else Ui.smallButton(c, "Aç") { startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }))
            addView(Ui.checkRow(c, batteryExempt(), "Pil tasarrufu dışında", if (batteryExempt()) null else "Telefon uygulamayı uyutabilir",
                if (batteryExempt()) null else Ui.smallButton(c, "Ayarla") {
                    try {
                        startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
                    } catch (_: Exception) {
                        startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                    }
                }))
            val sentRecently = GatewayState.lastSendAt > 0 && System.currentTimeMillis() - GatewayState.lastSendAt < 5 * 60_000
            val serverDetail = when {
                GatewayState.lastSendAt > 0 && (GatewayState.lastErrorAt < GatewayState.lastSendAt) -> "Son gönderim ${Ui.ago(GatewayState.lastSendAt)}"
                GatewayState.lastError != null -> "${GatewayState.lastError} (${Ui.ago(GatewayState.lastErrorAt)})"
                else -> "Ölçüm bekleniyor"
            }
            addView(Ui.checkRow(c, sentRecently, "Sunucu bağlantısı", serverDetail, null))
            addView(if (running)
                Ui.button(c, "Durdur", Ui.MUTED) { stopGateway(); render() }
            else
                Ui.button(c, "Başlat", Ui.OK) { startGateway(); render() })
        })
    }

    private fun renderSensors() {
        val c = this
        val now = System.currentTimeMillis()
        val list = GatewayState.sensors.values.sortedWith(compareBy({ it.encrypted }, { -it.lastSeen }))
        val names = names()
        root.addView(Ui.title(c, "Sensörler (${list.size})"))
        if (list.isEmpty()) {
            root.addView(Ui.card(c).apply {
                addView(Ui.text(c, if (GatewayState.scanning) "Henüz termometre görülmedi. Sensörler birkaç saniyede bir yayın yapar; telefona yakın olduklarından emin olun." else "Başlatınca yakındaki termometreler burada görünecek.", 14f, Ui.MUTED))
            })
            return
        }
        for (s in list) {
            val stale = now - s.lastSeen > 10 * 60_000
            root.addView(Ui.card(c).apply {
                alpha = if (stale) 0.55f else 1f
                val name = names.optString(s.mac.lowercase().replace(":", ""), "")
                addView(LinearLayout(c).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    addView(Ui.text(c, name.ifEmpty { "Yeni sensör" }, 16f, Ui.TEXT, true).apply {
                        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                    })
                    addView(Ui.text(c, "sinyal ${s.rssi} dBm", 12f, Ui.MUTED))
                })
                addView(Ui.text(c, s.mac, 12f, Ui.MUTED))
                if (s.encrypted && s.temp == null) {
                    addView(Ui.text(c, "Xiaomi'nin kendi yazılımı: değerler şifreli, okunamıyor. Bu sensöre pvvx yazılımı yüklenmeli (panelde Gateway sayfasında anlatılıyor).", 13.5f, Ui.WARN).apply {
                        setPadding(0, Ui.dp(c, 8), 0, 0)
                    })
                } else if (s.temp != null) {
                    addView(LinearLayout(c).apply {
                        orientation = LinearLayout.HORIZONTAL
                        gravity = Gravity.BOTTOM
                        setPadding(0, Ui.dp(c, 6), 0, 0)
                        addView(Ui.text(c, String.format("%.1f°C", s.temp), 30f, Ui.TEXT, true))
                        addView(Ui.text(c, String.format("   %%%.0f nem", s.humidity), 16f, Ui.MUTED))
                        s.battery?.let { addView(Ui.text(c, "   pil %$it", 14f, if (it < 20) Ui.BAD else Ui.MUTED)) }
                        s.voltage?.let { mv ->
                            val tone = when { mv < 2700 -> Ui.BAD; mv < 2900 -> Ui.WARN; else -> Ui.MUTED }
                            addView(Ui.text(c, String.format(" · %.2f V", mv / 1000.0), 14f, tone))
                        }
                    })
                    val sent = if (s.lastSent > 0) "gönderildi ${Ui.ago(s.lastSent)}" else "henüz gönderilmedi"
                    addView(Ui.text(c, "okundu ${Ui.ago(s.lastReading)} · $sent", 12.5f, if (s.lastSent > 0) Ui.MUTED else Ui.WARN))
                }
                if (stale) addView(Ui.text(c, "Son ${Ui.ago(s.lastSeen)} görüldü — menzil dışında ya da pili bitmiş olabilir", 12.5f, Ui.WARN))
            })
        }
        if (list.any { it.encrypted }) {
            root.addView(Ui.text(c, "Not: “şifreli” görünen sensörler değer göndermez; pvvx yüklendikten sonra kendiliğinden okunmaya başlar.", 12.5f, Ui.MUTED).apply {
                setPadding(Ui.dp(c, 4), Ui.dp(c, 8), 0, 0)
            })
        }
    }

    /** Tanı: yakındaki Bluetooth cihazları. Termometreye benzeyenler üstte ve vurgulu. */
    private fun renderNearby() {
        val c = this
        val now = System.currentTimeMillis()
        val all = Diag.devices.values.filter { now - it.lastSeen < 5 * 60_000 }
        val thermo = with(Diag) { all.filter { it.looksLikeThermometer() } }.sortedByDescending { it.rssi }
        val others = (all - thermo.toSet()).sortedByDescending { it.rssi }.take(8)
        root.addView(Ui.title(c, "Yakındaki cihazlar (${all.size})"))
        root.addView(Ui.card(c).apply {
            if (all.isEmpty()) {
                addView(Ui.text(c, "Adı ya da verisi olan hiçbir Bluetooth cihazı görülmedi. Tarama sonuç vermiyor olabilir: Konum (GPS) ve Bluetooth açık mı?", 13.5f, Ui.WARN))
                return@apply
            }
            for (d in thermo + others) {
                val isT = with(Diag) { d.looksLikeThermometer() }
                addView(Ui.text(c, "${if (isT) "◉ " else ""}${d.name ?: "(adsız)"}  ·  ${d.rssi} dBm", 14f, if (isT) Ui.TEXT else Ui.MUTED, isT).apply {
                    setPadding(0, Ui.dp(c, 6), 0, 0)
                })
                val svc = if (d.service.isEmpty()) "yayın verisi yok" else d.service.keys.joinToString(", ") { "0x$it" }
                addView(Ui.text(c, "${d.mac} · $svc${d.parsed?.let { " · $it" } ?: ""}", 11.5f, Ui.MUTED))
            }
            addView(Ui.text(c, "Bu liste birkaç dakikada bir sunucuya da gönderilir; sorun giderirken kullanılır.", 11.5f, Ui.MUTED).apply {
                setPadding(0, Ui.dp(c, 10), 0, 0)
            })
        })
    }

    private fun renderFooter() {
        val c = this
        root.addView(Ui.title(c, "Ayrıntılar"))
        root.addView(Ui.card(c).apply {
            addView(Ui.text(c, "Görülen Bluetooth yayını: ${GatewayState.seenAds} (yakındaki tüm cihazlar)", 13f, Ui.MUTED))
            addView(Ui.text(c, "Gönderilen ölçüm: ${GatewayState.sentOk} · başarısız deneme: ${GatewayState.sendErrors}", 13f, Ui.MUTED))
            addView(Ui.text(c, "Sunucu: $serverUrl", 13f, Ui.MUTED))
            val crashAt = prefs.getLong(Prefs.LAST_CRASH_AT, 0)
            if (crashAt > 0 && System.currentTimeMillis() - crashAt < 24 * 3600_000) {
                addView(Ui.text(c, "Son çökme: ${Ui.ago(crashAt)} — ayrıntısı sunucuya iletildi", 13f, Ui.WARN))
                addView(Ui.text(c, (prefs.getString(Prefs.LAST_CRASH, "") ?: "").lineSequence().take(3).joinToString("\n"), 11f, Ui.MUTED))
            }
            addView(Ui.smallButton(c, "Eşleştirmeyi kaldır") {
                AlertDialog.Builder(c)
                    .setMessage("Bu telefonun sunucu bağlantısı silinsin mi? Yeniden kodla eşleştirmeniz gerekir.")
                    .setPositiveButton("Sil") { _, _ ->
                        stopGateway()
                        prefs.edit().remove(Prefs.TOKEN).apply()
                        render()
                    }
                    .setNegativeButton("Vazgeç", null)
                    .show()
            }.apply {
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = Ui.dp(c, 10) }
            })
        })
    }
}
