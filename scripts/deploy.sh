#!/usr/bin/env bash
# Build locally, copy the build to a server over SSH and (re)start it with PM2.
#   DEPLOY_HOST=user@server DEPLOY_DIR=/opt/lettero scripts/deploy.sh
# The server needs Node.js 22+, PM2 and a .env in DEPLOY_DIR (see .env.example). Prints no secrets.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${DEPLOY_HOST:?set DEPLOY_HOST, e.g. user@server}"
DIR=${DEPLOY_DIR:-/opt/lettero}

npm run build
ssh "$DEPLOY_HOST" "mkdir -p '$DIR/build' '$DIR/deploy/pm2'"
rsync -az --delete build/ "$DEPLOY_HOST:$DIR/build/"
rsync -az package.json package-lock.json "$DEPLOY_HOST:$DIR/"
rsync -az deploy/pm2/ecosystem.config.cjs "$DEPLOY_HOST:$DIR/deploy/pm2/"
ssh "$DEPLOY_HOST" "cd '$DIR' && npm ci --omit=dev --no-audit --no-fund >/dev/null && \
  (pm2 describe \"\${LETTERO_PM2_NAME:-lettero}\" >/dev/null 2>&1 && pm2 reload deploy/pm2/ecosystem.config.cjs --update-env || pm2 start deploy/pm2/ecosystem.config.cjs) && pm2 save >/dev/null"
echo "deployed to $DEPLOY_HOST:$DIR"
