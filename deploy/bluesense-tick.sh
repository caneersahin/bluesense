#!/usr/bin/env bash
# BlueSense otomasyon saat tıkırtısı. /usr/local/bin/bluesense-tick olarak kurulur.
# systemd zamanlayıcısı (bluesense-tick.timer) her dakika başında çalıştırır.
# Ayarlar: /etc/bluesense/tick.env  (BLUESENSE_URL, AUTOMATION_TOKEN) — root, 600.
set -euo pipefail
: "${BLUESENSE_URL:?}" "${AUTOMATION_TOKEN:?}"
# Yanıt yalnızca hata olursa günlüğe düşer (journalctl -u bluesense-tick).
out=$(curl -sS --max-time 55 -X POST \
  -H "Authorization: Bearer ${AUTOMATION_TOKEN}" \
  -w '\n%{http_code}' "${BLUESENSE_URL%/}/api/automation/tick") || { echo "istek başarısız"; exit 1; }
code=${out##*$'\n'}
body=${out%$'\n'*}
if [ "$code" != "200" ]; then echo "HTTP $code: $body"; exit 1; fi
# Bir kural çalıştıysa günlüğe yaz
case "$body" in *'"ran":[]'*) ;; *) echo "$body" ;; esac
