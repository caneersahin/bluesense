#!/usr/bin/env bash
# BlueSense yayınlama betiği. Sunucuda /opt/bluesense/bluesense-deploy olarak kurulur.
#
# GitHub Actions bu betiği "zorunlu komut" (authorized_keys command=) üzerinden çağırır;
# o anahtarla sunucuda bundan başka hiçbir şey çalıştırılamaz. Depodan otomatik güncellenmez:
# değişirse elle yeniden kurulur (sudo install -m 755 deploy/bluesense-deploy.sh /opt/bluesense/bluesense-deploy).
# Kullanım:  bluesense-deploy <commit-sha>      (elle: bluesense-deploy main)
set -euo pipefail

REPO_DIR=/opt/bluesense/repo
REPO_URL=https://github.com/caneersahin/bluesense.git
LOCK=/opt/bluesense/deploy.lock
PORT=3200

REF="${1:-${SSH_ORIGINAL_COMMAND:-}}"
REF="${REF#deploy }"
if [[ ! "$REF" =~ ^([0-9a-f]{7,40}|main)$ ]]; then
  echo "Geçersiz commit: '$REF'" >&2
  exit 2
fi

exec 9>"$LOCK"
flock -n 9 || { echo "Başka bir yayınlama sürüyor" >&2; exit 3; }

log() { echo "[$(date '+%F %T')] $*"; }

if [ ! -d "$REPO_DIR/.git" ]; then
  log "Depo ilk kez klonlanıyor"
  git clone -q "$REPO_URL" "$REPO_DIR"
fi
cd "$REPO_DIR"

log "Kod çekiliyor: $REF"
git fetch -q --prune origin '+refs/heads/*:refs/remotes/origin/*'
if [ "$REF" = main ]; then REF=$(git rev-parse origin/main); fi
git checkout -q --force --detach "$REF"
log "Sürüm: $(git log -1 --format='%h %s')"

log "Bağımlılıklar"
npm ci --no-audit --no-fund --loglevel=error

log "Derleme"
NEXT_TELEMETRY_DISABLED=1 npm run build --silent
install -d -m 755 .next/cache

log "Servis yeniden başlatılıyor"
sudo systemctl restart bluesense-web

for i in $(seq 1 30); do
  if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/login"; then
    log "Yayında ($(git rev-parse --short HEAD))"
    exit 0
  fi
  sleep 1
done
log "HATA: servis 30 sn içinde cevap vermedi"
sudo journalctl -u bluesense-web -n 30 --no-pager || true
exit 1
