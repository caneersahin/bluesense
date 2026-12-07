#!/usr/bin/env bash
# Gateway APK'sını GitHub'dan sunucuya kopyalar. /opt/bluesense/bluesense-apk-sync olarak kurulur.
# Neden: Android 6 Let's Encrypt köklerini tanımaz; GitHub'ın dosya sunucusu da Let's Encrypt kullanıyor.
# Caddy APK'yı http://bluesense.canersahin.com/apk adresinden doğrudan verir.
# bluesense-apk-sync.timer 15 dakikada bir çalıştırır; yalnızca sürüm değiştiyse indirir.
set -euo pipefail
DIR=/opt/bluesense/apk
BASE=https://github.com/caneersahin/bluesense/releases/download/gateway-latest
mkdir -p "$DIR"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

curl -fsSL --max-time 30 -o "$tmp/v.json" "$BASE/gateway-version.json"
if [ -f "$DIR/gateway-version.json" ] && cmp -s "$tmp/v.json" "$DIR/gateway-version.json" && [ -f "$DIR/bluesense-gateway.apk" ]; then
  exit 0
fi
curl -fsSL --max-time 120 -o "$tmp/a.apk" "$BASE/bluesense-gateway.apk"
# Gerçekten APK mı (zip imzası, makul boyut)?
[ "$(head -c 2 "$tmp/a.apk")" = "PK" ] || { echo "İndirilen dosya APK değil"; exit 1; }
[ "$(stat -c %s "$tmp/a.apk")" -gt 100000 ] || { echo "APK çok küçük"; exit 1; }
install -m 644 "$tmp/a.apk" "$DIR/bluesense-gateway.apk.new" && mv -f "$DIR/bluesense-gateway.apk.new" "$DIR/bluesense-gateway.apk"
install -m 644 "$tmp/v.json" "$DIR/gateway-version.json"
echo "APK güncellendi: $(cat "$DIR/gateway-version.json")"
