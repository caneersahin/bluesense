# BlueSense Home

Evdeki Xiaomi Mijia (LYWSD03MMC) sıcaklık/nem ölçerleri ve Tuya akıllı prizi **tek panelden** yöneten, Vercel'de yayınlanan bir PWA.

```
[3x Mijia sensör] --BLE--> [Android gateway] --HTTPS POST--> /api/ingest --> Upstash Redis (30 gün TTL)
[Tuya prizi] <--Tuya Cloud API-- /api/plug* <-- panel & NFC
[iPhone NFC + Kestirmeler] --HTTPS--> /api/* (token korumalı)
```

- **Framework:** Next.js 16 (App Router) + TypeScript + Tailwind
- **Depo:** Upstash Redis — her kayıtta 30 günden eskisi otomatik budanır
- **Priz:** Tuya Cloud API (`@tuya/tuya-connector-nodejs`)
- **PWA:** manifest + service worker (iPhone'a ana ekrana eklenebilir)

---


> **2026-12-05: Kendi sunucuya taşındı.** Canlı adres **https://bluesense.canersahin.com** (sunucu 202.92.21.63).
> Vercel ve Upstash artık kullanılmıyor: veriler sunucuda SQLite'ta (`/var/lib/bluesense/bluesense.db`),
> ayarlar `/etc/bluesense/app.env` (root, 600). Eski `bluesense.vercel.app` adresi yalnızca yeni adrese
> yönlendirir (`vercel.json`), eski NFC kestirmeleri ve gateway çalışmaya devam eder.
> Sunucu düzeni: kod `/opt/bluesense/repo`, servis `bluesense-web` (127.0.0.1:3200, kullanıcı `bluesense`),
> zamanlayıcı `bluesense-tick.timer`, Caddy bloğu `deploy/Caddyfile.snippet`.
> Yayın: **otomatik.** `main`'e push → GitHub Actions (`.github/workflows/deploy.yml`) tsc + lint + build; geçerse
> `DEPLOY_SSH_KEY` ile yayınlar (sunucuda `command="/opt/bluesense/bluesense-deploy",restrict`, bu PC'de `~/.ssh/bluesense_gha_deploy`).
> Elle: `ssh -i ~/.ssh/ucus_takip_ed25519 deploy@202.92.21.63 /opt/bluesense/bluesense-deploy <commit|main>` (GitHub'dan çeker, derler, yeniden başlatır).
> Aşağıdaki Upstash / Vercel kurulum adımları tarihçe olarak duruyor.

## 1) Ortam değişkenleri

`.env.local` (yerel) veya Vercel → Project Settings → Environment Variables:

| Değişken | Açıklama |
|---|---|
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Upstash konsolundan "REST API" sekmesi |
| `TUYA_BASE_URL` | `https://openapi.tuyaeu.com` (Central Europe) |
| `TUYA_ACCESS_ID` / `TUYA_ACCESS_SECRET` | Tuya IoT projesi anahtarları |
| `TUYA_DEVICE_ID` | Prizin cihaz ID'si (Cloud → Devices) |
| `TUYA_SWITCH_CODE` | Aç/kapat kodu — genelde `switch_1` |
| `INGEST_TOKEN` | Gateway'in veri yazması için sır |
| `API_TOKEN` | NFC/Kestirmeler okuma+kontrol için sır |
| `PANEL_PASSWORD` | Panel (`/`) giriş parolası. Boşsa panel herkese açık — deploy öncesi ayarla. |
| `AUTOMATION_TOKEN` | **İsteğe bağlı.** Tıkırtı sırrı yalnızca sunucuda (`/etc/bluesense/tick.env`) durur; kodda (`lib/auth.ts`) SHA-256 özeti var, Vercel'e eklemek gerekmez. Sır değiştirilirse ya buraya yeni sır girilir ya da koddaki özet güncellenir. |

> `INGEST_TOKEN` ve `API_TOKEN` zaten rastgele üretildi (`.env.local` içinde). Yeni üretmek için:
> `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`

### Upstash (2 dk)
1. https://console.upstash.com → **Create Database** (Region: Frankfurt/EU önerilir).
2. Veritabanı → **REST API** sekmesi → `UPSTASH_REDIS_REST_URL` ve `..._TOKEN` değerlerini kopyala.

### Tuya `device_id`
1. https://iot.tuya.com → projen → **Devices** → **Link App Account** ile prizin bağlı olduğundan emin ol.
2. Cihaz listesinde prizin **Device ID**'sini `TUYA_DEVICE_ID`'ye yaz.
3. Aç/kapat çalışmazsa `TUYA_SWITCH_CODE`'u `switch` yap.

---

## 2) Yerel çalıştırma

```bash
npm install
npm run dev        # http://localhost:3000
```

İkonları yeniden üretmek istersen: `node scripts/gen-icons.mjs`

---

## 3) Vercel'e dağıtım

1. Repoyu GitHub'a push et, Vercel'de **Import**.
2. Yukarıdaki tüm ortam değişkenlerini Vercel'e gir.
3. Deploy. PWA için iPhone'da Safari → Paylaş → **Ana Ekrana Ekle**.

---

## 4) API uçları

| Uç | Yöntem | Açıklama |
|---|---|---|
| `/api/ingest` | POST | Gateway ölçüm yazar. `INGEST_TOKEN` gerekir. |
| `/api/sensors` | GET | Tüm sensörlerin son değeri (+`?hours=24` ile geçmiş). `API_TOKEN`. |
| `/api/sensors/text` | GET | Kestirmeler'in sesli okuması için düz Türkçe metin. `API_TOKEN`. |
| `/api/plug/status` | GET | Priz durumu. `API_TOKEN`. |
| `/api/plug/toggle` | GET | Prizi aç↔kapat (NFC için ideal). `API_TOKEN`. |
| `/api/plug?state=on\|off` | GET/POST | Prizi aç/kapat. `API_TOKEN`. |
| `/api/automation/tick` | POST | Otomasyon saat tıkırtısı (sunucudaki zamanlayıcı her dakika). `AUTOMATION_TOKEN`. |

Token, `?token=...` sorgu parametresi **veya** `Authorization: Bearer ...` başlığıyla gönderilir.

Priz uçlarına `&priz=<kısa ad>` eklenince o priz kontrol edilir (kısa ad Prizler sayfasında yazar); eklenmezse listedeki ilk priz.

### `/api/ingest` beklediği gövde (esnek)
Tek nesne ya da dizi; alan adları esnektir:
```json
{ "id": "A4:C1:38:12:34:56", "temp": 22.6, "humidity": 48, "battery": 91 }
```
Kabul edilen eş anlamlılar: `id|mac|address`, `temp|tempc|temperature`, `humidity|hum`, `battery|batt`.

---

## 5) Sensörler: pvvx firmware + gateway

**a) Mijia'lara pvvx/ATC firmware (tek seferlik, tarayıcıdan):**
- https://pvvx.github.io/ATC_MiThermometer/TelinkMiFlasher.html (Chrome, Web Bluetooth).
- "Connect" → cihazı seç → "Do Activation" → "Custom firmware" flash.
- Sonrası: cihaz sıcaklık/nem'i sürekli BLE advertisement olarak yayınlar (bağlantı gerekmez).
- Her cihazın MAC'ini not al; `lib/config.ts` içindeki `SENSOR_ROOMS`'a oda adlarıyla ekle.

**b) Android gateway → `/api/ingest`:** _(bu adımı birlikte netleştireceğiz — aşağıdaki nota bak)_
Gateway, taradığı reklam paketlerini periyodik olarak `POST /api/ingest?token=INGEST_TOKEN` adresine JSON gönderir.

> **Açık karar:** "Hazır uygulama" olarak konuştuğumuz Theengs Gateway, veriyi **MQTT** ile yayınlar; doğrudan HTTP POST yapmaz. Vercel'e ulaştırmak için üç gerçek seçenek var:
> 1. **Küçük özel Android app / Tasker akışı** — reklam paketini okuyup doğrudan HTTP POST eder (en az ek parça).
> 2. **Theengs (Android/ESP32) + MQTT broker + minik köprü** — broker'dan ingest'e ileten küçük bir servis.
> 3. **ESP32 (~5$)** — pvvx sensörleri okuyup doğrudan HTTP POST eder; telefon piline yük olmaz, 7/24 stabil.
>
> Hangisini seçtiğimize göre bu parçayı yazacağız. `/api/ingest` kontratı hepsine uygun.

---

## 6) NFC + Apple Kestirmeler

Her NFC etiketi için **Kestirmeler → Otomasyon → NFC**:

- **Sıcaklıkları sesli oku:**
  `URL İçeriğini Al` → `https://<alan-adın>/api/sensors/text?token=API_TOKEN` → `Metni Söyle`.
- **Prizi aç/kapat:**
  `URL İçeriğini Al` → `https://<alan-adın>/api/plug/toggle?token=API_TOKEN`.
- **Prizi aç (sabit):** `.../api/plug?state=on&token=API_TOKEN`

> Token URL'de göründüğü için bu kestirmeleri kişisel telefonunda tut.

## 7) Prizler ve otomasyon

- **Prizler** (`/prizler`): Tuya prizleri Redis'te (`bs:plugs`) tutulur, panelden eklenir; eklerken prize bağlanılıp denenir. Kayıt hiç yoksa eski `TUYA_DEVICE_ID` prizi varsayılan olarak görünür.
- **Otomasyon** (`/otomasyon`): haftalık veya tek seferlik "aç / kapat" kuralları, çalışmayacağı günler, durdur / devam ettir, son çalışmalar. Kod: `lib/automation.ts`.
- **Güvenlik ilkesi:** kural saatinde önce priz okunur; zaten istenen durumdaysa komut gitmez. Değilse kesin "açık / kapalı olsun" komutu gider ve doğrulanır (3 deneme). Otomasyon asla "tersine çevir" kullanmaz. Kural her gün bir kez çalışır (Redis kilidi), kaçan tıkırtı 10 dk içinde telafi edilir, kural saatinden sonra kaydedilen kural o gün tetiklenmez.
- **Saat tıkırtısı:** Vercel ücretsiz planı dakikalık zamanlayıcı vermediği için kendi sunucumuzdaki (202.92.21.63) systemd zamanlayıcısı her dakika `POST /api/automation/tick` çağırır. Dosyalar `deploy/`. Kurulum (sunucuda):

  ```sh
  sudo install -d -m 755 /opt/bluesense && sudo install -m 755 deploy/bluesense-tick.sh /opt/bluesense/bluesense-tick
  sudo install -m 644 deploy/bluesense-tick.service deploy/bluesense-tick.timer /etc/systemd/system/
  # /etc/bluesense/tick.env (root, 600): BLUESENSE_URL=http://127.0.0.1:3200 ve AUTOMATION_TOKEN=...
  sudo systemctl daemon-reload && sudo systemctl enable --now bluesense-tick.timer
  journalctl -u bluesense-tick -f    # yalnızca hatalar ve çalışan kurallar
  ```

  Otomasyon sayfasındaki "Zamanlayıcı çalışıyor · son sinyal …" göstergesi tıkırtıların geldiğini gösterir.

---

## 8) Güvenlik notları

- **Sırlar yalnızca sunucuda:** Tuya anahtarları ve token'lar `/api` ve server action'larda kalır; panel/PWA istemcisine sızmaz.
- **Panel parola kapısı:** `PANEL_PASSWORD` ayarlıysa `/` ve tüm panel sayfaları parola sorar (`middleware.ts` + `/login`, httpOnly cookie). `/api/*` uçları bu kapıdan muaftır; onlar kendi `INGEST_TOKEN`/`API_TOKEN`'larıyla korunur. **Deploy etmeden önce `PANEL_PASSWORD` ayarla** — boşsa panel herkese açıktır.
- Tuya secret'ı sohbette paylaşıldıysa, Tuya panelinden bir kez resetleyip yenisini env'e koymak en temizi.
