#!/usr/bin/env bash
# Builds a throw-away local Stalwart ("stw-local") from nothing and applies setup.mjs. Laptop only.
# Everything it creates lives in $DIR (default .stalwart-local, kept out of git via .git/info/exclude).
# Ports are bound to 127.0.0.1 only. Re-run safe: an existing container is kept.
#   NAME=stw-local DOMAIN=local.test DIR=.stalwart-local BASE=2000 ./deploy/stalwart/local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
NAME=${NAME:-stw-local}; DOMAIN=${DOMAIN:-local.test}; DIR=${DIR:-.stalwart-local}; ADMIN_PORT=${ADMIN_PORT:-8480}
SMTP_PORT=${SMTP_PORT:-2525}; SUBM_PORT=${SUBM_PORT:-2465}; IMAPS_PORT=${IMAPS_PORT:-2993}
IMAGE=ghcr.io/stalwartlabs/stalwart:v1.3.1
DIR=$(realpath -m "$DIR")
mkdir -p "$DIR/etc" "$DIR/data" "$DIR/tls"; chmod 777 "$DIR/etc" "$DIR/data"

# self-signed TLS cert and a TEST DKIM key (never the production key)
[ -f "$DIR/tls/fullchain.pem" ] || { openssl req -x509 -newkey rsa:2048 -nodes -keyout "$DIR/tls/privkey.pem" -out "$DIR/tls/fullchain.pem" -days 365 \
  -subj "/CN=mail.$DOMAIN" -addext "subjectAltName=DNS:mail.$DOMAIN,DNS:localhost,IP:127.0.0.1" 2>/dev/null; chmod 644 "$DIR"/tls/*.pem; }
[ -f "$DIR/dkim-test.pem" ] || openssl genrsa -traditional -out "$DIR/dkim-test.pem" 2048 2>/dev/null

if ! docker ps -a --format '{{.Names}}' | grep -qx "$NAME"; then
  REC=$(openssl rand -hex 12)
  docker run -d --name "$NAME" -e "STALWART_RECOVERY_ADMIN=recovery:$REC" \
    -p "127.0.0.1:$ADMIN_PORT:8080" -p "127.0.0.1:$SMTP_PORT:25" -p "127.0.0.1:$SUBM_PORT:465" -p "127.0.0.1:$IMAPS_PORT:993" \
    -v "$DIR/etc:/etc/stalwart" -v "$DIR/data:/var/lib/stalwart" -v "$DIR/tls:/etc/stalwart/tls:ro" "$IMAGE" >/dev/null
  for _ in $(seq 30); do curl -s -o /dev/null -u "recovery:$REC" "http://127.0.0.1:$ADMIN_PORT/jmap/session" && break; sleep 1; done
  # first start = bootstrap mode: name the host/domain; Stalwart answers with the generated admin login
  ACC=$(curl -s -u "recovery:$REC" "http://127.0.0.1:$ADMIN_PORT/jmap/session" | python3 -c 'import json,sys; print(next(iter(json.load(sys.stdin)["accounts"])))')
  OUT=$(curl -s -u "recovery:$REC" -H 'Content-Type: application/json' "http://127.0.0.1:$ADMIN_PORT/jmap/" -d "{\"using\":[\"urn:ietf:params:jmap:core\",\"urn:stalwart:jmap\"],\"methodCalls\":[[\"x:Bootstrap/set\",{\"accountId\":\"$ACC\",\"update\":{\"singleton\":{\"defaultHostname\":\"mail.$DOMAIN\",\"defaultDomain\":\"$DOMAIN\",\"requestTlsCertificate\":false,\"generateDkimKeys\":true}}},\"a\"]]}")
  echo "$OUT" | python3 -c 'import json,sys; u=json.load(sys.stdin)["methodResponses"][0][1]["updated"]["singleton"]; print(u["username"], u["secret"])' > "$DIR/admin.txt"
  chmod 600 "$DIR/admin.txt"
  docker rm -f "$NAME" >/dev/null   # recreate without the recovery admin; data stays in $DIR
  docker run -d --name "$NAME" \
    -p "127.0.0.1:$ADMIN_PORT:8080" -p "127.0.0.1:$SMTP_PORT:25" -p "127.0.0.1:$SUBM_PORT:465" -p "127.0.0.1:$IMAPS_PORT:993" \
    -v "$DIR/etc:/etc/stalwart" -v "$DIR/data:/var/lib/stalwart" -v "$DIR/tls:/etc/stalwart/tls:ro" "$IMAGE" >/dev/null
fi
read -r AUSER APASS < "$DIR/admin.txt"
for _ in $(seq 40); do curl -s -o /dev/null -u "$AUSER:$APASS" "http://127.0.0.1:$ADMIN_PORT/jmap/session" && break; sleep 1; done
STW_URL="http://127.0.0.1:$ADMIN_PORT" STW_USER="$AUSER" STW_PASS="$APASS" MAIL_DOMAIN="$DOMAIN" \
  APP_IP="${APP_IP:-127.0.0.1,172.17.0.1}" DKIM_KEY_FILE="$DIR/dkim-test.pem" node deploy/stalwart/setup.mjs
docker restart "$NAME" >/dev/null   # listener changes (pop3/sieve/https removed) need one restart
echo "Stalwart up: admin API http://127.0.0.1:$ADMIN_PORT  SMTP 127.0.0.1:$SMTP_PORT  submissions 127.0.0.1:$SUBM_PORT  IMAPS 127.0.0.1:$IMAPS_PORT"
echo "admin login is in $DIR/admin.txt (not in git)"
