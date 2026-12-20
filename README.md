# Lettero

A self-hosted web mail client and admin panel for your own mail domain. Lettero runs next to a
[Stalwart](https://stalw.art) (recommended) or [Mailu](https://mailu.io) mail server and gives your users a fast,
familiar inbox in the browser, and gives you a simple page to manage accounts. The interface is in Indonesian.

Built with SvelteKit, Svelte 5 and Tailwind CSS. Runs as a single Node.js process.

## Features

**Mail**
- Inbox, Starred, Sent, Drafts, Spam and Trash, with search, unread counts and bulk actions
- Compose, reply and forward with attachments and inline images; drafts are saved to the server
- HTML mail is sanitized; remote images stay blocked until the reader allows them
- Light and dark mode, works on desktop and mobile

**Account settings (every user)**
- Display name, password change, storage usage
- Forwarding (with or without keeping a copy) and automatic replies with start and end dates

**Admin (accounts with the admin role)**
- Create, disable and re-enable accounts, reset passwords, set storage quotas and the admin role
- Force a password change at next sign-in, private notes per account
- Aliases (one address to many recipients), global spam filter strictness

**Security**
- Users sign in with their own mail password over IMAP; the browser only gets an HttpOnly session cookie and the
  password is kept encrypted in server memory
- Rate-limited sign-in per IP and per address, strict Content-Security-Policy, server-side role checks

## How it works

```
Browser ──HTTPS──> nginx ──> Lettero (Node.js, 127.0.0.1)
                               ├── IMAP 993 / SMTP 465  ──> mail server  (as the signed-in user)
                               └── management API       ──> mail server  (admin pages, one service account)
```

## Quick start (development)

Requirements: Node.js 22+, Docker.

```bash
npm ci
docker compose -f docker-compose.test.yml up -d     # GreenMail test server on 127.0.0.1
cp .env.example .env                                # then edit, see docs/configuration.md
npm run dev
```

For a local Stalwart instead of GreenMail, run `deploy/stalwart/local.sh` (Docker, binds to 127.0.0.1 only).
Self-signed certificates are accepted only with `DEV_INSECURE_TLS=1` and `NODE_ENV` other than `production`.

## Tests

```bash
npm run test:unit        # unit tests, no services needed
npm test                 # unit + integration (needs the GreenMail container)
npm run build
```

## Deployment

See [docs/deployment.md](docs/deployment.md) for a full guide: Stalwart with Docker, DNS records, TLS with certbot,
nginx and PM2. Every setting is described in [docs/configuration.md](docs/configuration.md).

## Project layout

```
src/
  lib/server/       server code: IMAP/SMTP, sessions, auth, backends (stalwart.ts, mailu.ts), sanitizing
  lib/components/   Svelte components
  routes/           pages: login, mail folders, compose (tulis), settings (pengaturan), admin (kelola)
tests/              unit and integration tests, sample .eml fixtures
deploy/
  stalwart/         docker-compose, setup.mjs (server configuration), accounts.mjs, certbot hook, local.sh
  nginx/            example site configuration
  pm2/              process file
scripts/deploy.sh   build and deploy over SSH
docs/               deployment and configuration guides
```

## Credits and license

Lettero is released under the [MIT License](LICENSE). It relies on Stalwart, Mailu and many open-source libraries;
see [CREDITS.md](CREDITS.md). Security reports: see [SECURITY.md](SECURITY.md).
