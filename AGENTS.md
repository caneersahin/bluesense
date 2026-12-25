<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# BlueSense Home — proje notu

Akıllı ev PWA'sı: Mijia sıcaklık/nem sensörleri + Tuya akıllı priz, tek panelde. Vercel'de yayınlanır. Detaylı kurulum/dağıtım için **README.md**.

- `lib/redis.ts` — Upstash; ölçümler `bs:hist:<id>` (sorted set, 30 günde budanır) + `bs:latest:<id>`.
- `lib/tuya.ts` — Tuya Cloud (EU endpoint); `readSwitch`/`writeSwitch` (kesin değer, asla tersine çevirme).
- `lib/plugs.ts` — priz listesi (Redis `bs:plugs`, boşsa env'deki `TUYA_DEVICE_ID`); `ensurePlug` = oku → gerekirse kesin komut → doğrula. Prizler SÜREKLİ OKUNMAZ (Tuya ücretsiz kotası): yalnızca panel açılınca (`app/plug-refresh.tsx`) ve komutta; ekranlar `lastSnapshot` gösterir.
- `lib/automation.ts` — kurallar, çalışmayacağı günler, `tick`, kayıt. Tıkırtıyı kendi sunucumuzdaki (202.92.21.63) systemd zamanlayıcısı her dakika atar (`deploy/`, README §7). İstanbul saati: `lib/time.ts`.
- `lib/auth.ts` — `INGEST_TOKEN` (gateway yazma), `API_TOKEN` (okuma/kontrol), `AUTOMATION_TOKEN` (tıkırtı) ayrı sırlar.
- `app/api/*` — ingest, sensors, sensors/text, plug (status/toggle/set, `?priz=` ile seçim), automation/tick. Hepsi `runtime=nodejs`.
- `app/page.tsx` (Ev), `app/otomasyon`, `app/prizler` — sunucu bileşenleri; değişiklikler server action (`app/actions.ts`). Ortak iskelet `app/ui.tsx`, alt menü `app/nav.tsx`.
- `middleware.ts` + `lib/session.ts` + `app/login` — `PANEL_PASSWORD` ile panel kapısı; `/api/*` muaf.
- Sırlar yalnızca sunucuda; istemciye sızmamalı.

**Barındırma (2026-12-05):** kendi sunucu 202.92.21.63, https://bluesense.canersahin.com. Veri SQLite (`lib/db.ts`, `BLUESENSE_DB`), Upstash yok. `bluesense.vercel.app` sadece yönlendirir (`vercel.json`). Sunucuda her şey kendi klasöründe: `/opt/bluesense`, `/etc/bluesense`, `/var/lib/bluesense`, servisler `bluesense-*`. Başka projelerin (Flyscope, Firsatolog) dosyalarına dokunulmaz. Yayın: `main`'e push → GitHub Actions (`deploy.yml`) test + otomatik yayın. Elle: `/opt/bluesense/bluesense-deploy <sha|main>` (admin girişi `~/.ssh/ucus_takip_ed25519`, kullanıcı `deploy`).

**Durum:** Upstash + Tuya (EU) + panel + parola kapısı uçtan uca test edildi, çalışıyor.
**Açık işler:** (1) Android gateway → `/api/ingest` entegrasyonu (Theengs MQTT-only → EMQX webhook; bkz. README §5). (2) Vercel deploy. (3) pvvx flash sonrası `SENSOR_ROOMS`'a gerçek MAC'ler.
