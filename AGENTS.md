<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# BlueSense Home — proje notu

Akıllı ev PWA'sı: Mijia sıcaklık/nem sensörleri + Tuya akıllı priz, tek panelde. Vercel'de yayınlanır. Detaylı kurulum/dağıtım için **README.md**.

- `lib/redis.ts` — Upstash; ölçümler `bs:hist:<id>` (sorted set, 30 günde budanır) + `bs:latest:<id>`.
- `lib/tuya.ts` — Tuya Cloud (EU endpoint); `getPlugState`/`setPlug`/`togglePlug`.
- `lib/auth.ts` — `INGEST_TOKEN` (gateway yazma) ve `API_TOKEN` (okuma/kontrol) ayrı sırlar.
- `app/api/*` — ingest, sensors, sensors/text, plug (status/toggle/set). Hepsi `runtime=nodejs`.
- `app/page.tsx` — sunucu bileşeni panel; priz kontrolü server action (`app/actions.ts`) ile.
- `middleware.ts` + `lib/session.ts` + `app/login` — `PANEL_PASSWORD` ile panel kapısı; `/api/*` muaf.
- Sırlar yalnızca sunucuda; istemciye sızmamalı.

**Durum:** Upstash + Tuya (EU) + panel + parola kapısı uçtan uca test edildi, çalışıyor.
**Açık işler:** (1) Android gateway → `/api/ingest` entegrasyonu (Theengs MQTT-only → EMQX webhook; bkz. README §5). (2) Vercel deploy. (3) pvvx flash sonrası `SENSOR_ROOMS`'a gerçek MAC'ler.
