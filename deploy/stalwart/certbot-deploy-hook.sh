#!/usr/bin/env bash
# Certbot deploy hook for Stalwart. Install as /etc/letsencrypt/renewal-hooks/deploy/stalwart.sh (root, chmod 755).
# Copies the renewed certificate where the container reads it and tells Stalwart to reload it (no restart).
# Needs /opt/stalwart/admin.env with STW_USER=... and STW_PASS=... (root, chmod 600; never in git).
set -euo pipefail
CERT_NAME=example.com   # edit: the certbot --cert-name that covers mail.<your domain>
[ "${RENEWED_LINEAGE:-}" ] || exit 0
case "$RENEWED_LINEAGE" in */"$CERT_NAME") ;; *) exit 0 ;; esac
install -m 644 "$RENEWED_LINEAGE/fullchain.pem" /opt/stalwart/tls/fullchain.pem
install -m 640 -g 2000 "$RENEWED_LINEAGE/privkey.pem" /opt/stalwart/tls/privkey.pem   # 2000 = the container user
# shellcheck disable=SC1091
. /opt/stalwart/admin.env
ACC=$(curl -s -u "$STW_USER:$STW_PASS" http://127.0.0.1:8480/jmap/session | python3 -c 'import json,sys; print(next(iter(json.load(sys.stdin)["accounts"])))')
curl -s -u "$STW_USER:$STW_PASS" -H 'Content-Type: application/json' http://127.0.0.1:8480/jmap/ \
  -d "{\"using\":[\"urn:ietf:params:jmap:core\",\"urn:stalwart:jmap\"],\"methodCalls\":[[\"x:Action/set\",{\"accountId\":\"$ACC\",\"create\":{\"r\":{\"@type\":\"ReloadTlsCertificates\"}}},\"a\"]]}" >/dev/null
