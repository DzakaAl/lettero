# Deployment

This guide sets up Lettero and a Stalwart mail server on one Linux server with Docker, nginx, certbot and PM2.
Replace `example.com` with your domain and `203.0.113.10` with your server's public IP everywhere.

## 1. DNS

Mail ports cannot go through a CDN proxy: if you use Cloudflare, set these records to **DNS only**.

| Type | Name | Value |
|---|---|---|
| A | `example.com` | `203.0.113.10` (the web app) |
| A | `mail` | `203.0.113.10` |
| MX | `@` | `mail.example.com`, priority 10 |
| TXT | `@` | `v=spf1 mx a:mail.example.com -all` |
| TXT | `dkim._domainkey` | `v=DKIM1; k=rsa; p=<public key, step 4>` |
| TXT | `_dmarc` | `v=DMARC1; p=quarantine; adkim=s; aspf=s; rua=mailto:admin@example.com` |
| SRV | `_imaps._tcp` | `0 1 993 mail.example.com` |
| SRV | `_submissions._tcp` | `0 1 465 mail.example.com` |

Ask your hosting provider to set the reverse DNS (PTR) of the IP to `mail.example.com`, otherwise outgoing mail
is likely to land in spam. Many providers block outgoing port 25 by default; check before you start.

## 2. Firewall

Open 25, 465 and 993 (mail) and 80, 443 (web). Keep the Stalwart admin port (8480) on 127.0.0.1 only.

## 3. TLS certificate

One certificate for both names, used by nginx and by Stalwart:

```bash
certbot certonly --webroot -w /var/www/certbot -d example.com -d mail.example.com --cert-name example.com
```

(Serve `/.well-known/acme-challenge/` from `/var/www/certbot` on port 80 first; the port 80 block in
[`deploy/nginx/lettero.conf.example`](../deploy/nginx/lettero.conf.example) does that.)

## 4. Stalwart

```bash
mkdir -p /opt/stalwart/{etc,data,tls} && chmod 777 /opt/stalwart/etc /opt/stalwart/data
cp deploy/stalwart/{docker-compose.yml,setup.mjs,accounts.mjs} /opt/stalwart/
echo 'PUBLIC_IP=203.0.113.10' > /opt/stalwart/.env
install -m 644 /etc/letsencrypt/live/example.com/fullchain.pem /opt/stalwart/tls/
install -m 640 -g 2000 /etc/letsencrypt/live/example.com/privkey.pem /opt/stalwart/tls/
```

**Bootstrap.** On its first start Stalwart runs in bootstrap mode. Add
`environment: ["STALWART_RECOVERY_ADMIN=recovery:<random>"]` to the service in `docker-compose.yml` and run
`docker compose up -d`. With that recovery login, call `x:Bootstrap/set` with `defaultHostname=mail.example.com`,
`defaultDomain=example.com` and `requestTlsCertificate=false`, and store the admin login it returns. Then remove the
`environment` line and run `docker compose up -d` again. [`deploy/stalwart/local.sh`](../deploy/stalwart/local.sh)
does the same API calls for a local instance: use it as the reference.

Put the admin login in `/opt/stalwart/admin.env` (`STW_USER=...`, `STW_PASS=...`, root only, `chmod 600`).

**Configure.** Create a DKIM key and apply the settings (listeners, ban rules, spam thresholds, certificate, DKIM):

```bash
openssl genrsa -traditional -out /opt/stalwart/dkim-example.com.key 2048 && chmod 600 /opt/stalwart/dkim-example.com.key
cd /opt/stalwart && set -a && . ./admin.env && set +a
MAIL_DOMAIN=example.com APP_IP=127.0.0.1,172.17.0.1 DKIM_KEY_FILE=/opt/stalwart/dkim-example.com.key node setup.mjs
docker restart stalwart
# public key for the DKIM DNS record:
openssl rsa -in /opt/stalwart/dkim-example.com.key -pubout -outform DER | base64 -w0
```

`APP_IP` must contain the address Stalwart sees for the app's connections (behind Docker port mapping that is the
bridge gateway, see `docker network inspect`), so failed logins relayed by the app never ban the app itself.
`setup.mjs` is safe to run again.

**Accounts.**

```bash
export MAIL_DOMAIN=example.com                    # STW_USER/STW_PASS are still set from admin.env
node accounts.mjs create lettero-api --admin      # service account for the app (STALWART_API_USER)
node accounts.mjs create admin --admin --name "Admin"
```

Each command prints the generated password once. Further accounts are easier to create in Lettero's admin page.

**Certificate renewal.** Install the hook so renewed certificates reach Stalwart without a restart:

```bash
install -m 755 deploy/stalwart/certbot-deploy-hook.sh /etc/letsencrypt/renewal-hooks/deploy/stalwart.sh
# edit CERT_NAME at the top of the installed file
certbot renew --dry-run
```

## 5. Lettero

On the server (Node.js 22+ and PM2 installed):

```bash
mkdir -p /opt/lettero /var/lib/lettero && chmod 700 /var/lib/lettero
cp .env.example /opt/lettero/.env && chmod 600 /opt/lettero/.env    # fill it in, see configuration.md
```

From your machine:

```bash
DEPLOY_HOST=user@server DEPLOY_DIR=/opt/lettero scripts/deploy.sh
```

Then install the nginx site from `deploy/nginx/lettero.conf.example`, `nginx -t` and reload.

## 6. Check

- Open `https://example.com`, sign in with the admin account, send a message to an outside address and reply to it.
  In the received message's headers, SPF, DKIM (`d=example.com; s=dkim`) and DMARC should all pass.
- `docker stats --no-stream stalwart` (about 100 to 150 MiB idle) and `ss -ltnp`: only 25, 465 and 993 public,
  8480 on 127.0.0.1.
- Keep Stalwart updated: it gets frequent security fixes.

## Backups

Back up `/opt/stalwart/data` (stop the container briefly, or use Stalwart's export), `/opt/stalwart/etc`,
the DKIM key, and Lettero's `DATA_DIR`.

## Known limits

- When two admins edit the same account at the same time, the last save wins.
- Changes to Stalwart's listener list and ban settings need one container restart (`setup.mjs` says so).
- With a Mailu backend, spam settings are per account and some admin features differ; Stalwart is recommended.
