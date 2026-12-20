<div align="center">

<img src="static/favicon.svg" width="72" alt="Lettero logo" />

# Lettero

**A self-hosted web mail client and admin panel for your own mail domain.**

Lettero runs next to a [Stalwart](https://stalw.art) (recommended) or [Mailu](https://mailu.io) mail server. It gives
your users a fast, familiar inbox in the browser, and gives you one simple page to manage every account.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node.js 22+](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)
![SvelteKit](https://img.shields.io/badge/SvelteKit-Svelte%205-FF3E00?logo=svelte&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Stalwart](https://img.shields.io/badge/mail_server-Stalwart%20%7C%20Mailu-4b5563)

[Features](#features) · [Screenshots](#screenshots) · [How it works](#how-it-works) ·
[Quick start](#quick-start-development) · [Deployment](#deployment)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/inbox-dark.webp" />
  <img src="docs/images/inbox-light.webp" alt="Lettero inbox" width="900" />
</picture>

</div>

> The interface is in Indonesian. All screenshots use demo accounts on `example.com`.

## Features

<table>
<tr>
<td width="50%" valign="top">

### ✉️ Mail
- Inbox, Starred, Sent, Drafts, Spam and Trash, with search, unread counts and bulk actions
- Compose, reply and forward with attachments and inline images; drafts are saved to the server
- HTML mail is sanitized; remote images stay blocked until the reader allows them
- Light and dark mode, works on desktop and mobile

</td>
<td width="50%" valign="top">

### 🏷️ Labels
- Up to 30 labels per user, with a shortcut in the sidebar
- Optional rules by sender address, sender domain or subject words
- Rules run **on the mail server** (Sieve), so new mail is labelled even when no browser is open

</td>
</tr>
<tr>
<td valign="top">

### ⚙️ Account settings (every user)
- Display name, password change and storage usage
- Forwarding to up to 10 addresses, with or without keeping a copy
- Automatic replies with start and end dates

</td>
<td valign="top">

### 🛡️ Admin (accounts with the admin role)
- Create, disable, re-enable and delete accounts; reset passwords
- Storage quota slider (128 MB to 10 GB) and the admin role
- One-time invite message with the new password, ready to copy
- Force a password change at next sign-in, private notes per account
- Aliases (one address to many recipients) and global spam filter strictness

</td>
</tr>
</table>

### 🔒 Security
- Users sign in with their own mail password over IMAP. The browser only gets an HttpOnly session cookie, and the
  password is kept encrypted in server memory.
- Rate-limited sign-in per IP and per address, strict Content-Security-Policy and server-side role checks.

## Screenshots

<table>
<tr>
<td width="50%"><img src="docs/images/login.webp" alt="Sign-in page" /><p align="center"><sub>Sign in</sub></p></td>
<td width="50%"><img src="docs/images/read-light.webp" alt="Reading a message with an attachment" /><p align="center"><sub>Reading a message</sub></p></td>
</tr>
<tr>
<td><img src="docs/images/compose-light.webp" alt="Compose window" /><p align="center"><sub>Compose</sub></p></td>
<td><img src="docs/images/settings-light.webp" alt="Account settings" /><p align="center"><sub>Settings: account, labels, forwarding, automatic replies</sub></p></td>
</tr>
<tr>
<td><img src="docs/images/admin-light.webp" alt="Account management" /><p align="center"><sub>Account management (admin)</sub></p></td>
<td><img src="docs/images/admin-dark.webp" alt="Account management in dark mode" /><p align="center"><sub>Dark mode</sub></p></td>
</tr>
</table>

<p align="center">
  <img src="docs/images/mobile.webp" alt="Lettero on a phone: inbox and an open message" width="560" />
  <br /><sub>On a phone</sub>
</p>

## How it works

```mermaid
flowchart LR
    B[Browser] -- HTTPS --> N[nginx]
    N --> L["Lettero<br/>Node.js on 127.0.0.1"]
    L -- "IMAP 993 / SMTP 465<br/>as the signed-in user" --> M[(Mail server<br/>Stalwart or Mailu)]
    L -- "management API<br/>one service account, admin pages" --> M
```

Lettero keeps no copy of the mail: messages stay on the mail server, and the app only stores small state files
(forwarding settings, labels, account notes).

## Quick start (development)

Requirements: Node.js 22+ and Docker.

```bash
npm ci
docker compose -f docker-compose.test.yml up -d     # GreenMail test server on 127.0.0.1
cp .env.example .env                                # then edit, see docs/configuration.md
set -a; . ./.env; set +a                            # the server reads settings from the environment
npm run dev
```

For a local Stalwart instead of GreenMail, run `deploy/stalwart/local.sh` (Docker, binds to 127.0.0.1 only).
Self-signed certificates are accepted only with `DEV_INSECURE_TLS=1` and `NODE_ENV` other than `production`.

## Tests

```bash
npm run test:unit        # unit tests, no services needed
npm test                 # unit + integration (needs the GreenMail container)
npm run check            # type check
npm run build
```

## Deployment

See [docs/deployment.md](docs/deployment.md) for the full guide: Stalwart with Docker, DNS records, TLS with certbot,
nginx and PM2. Every setting is described in [docs/configuration.md](docs/configuration.md).

`deploy/stalwart/setup.mjs` configures Stalwart and is safe to run again. Among other things it turns on info-level
logging, so `docker logs stalwart` shows incoming and outgoing mail (Docker keeps at most 3 × 10 MB of logs).

## Project layout

```
src/
  lib/server/       server code: IMAP/SMTP, sessions, auth, labels, backends (stalwart.ts, mailu.ts), sanitizing
  lib/components/   Svelte components
  routes/           pages: login, mail folders, compose (tulis), labels (label), settings (pengaturan), admin (kelola)
tests/              unit and integration tests, sample .eml fixtures
deploy/
  stalwart/         docker-compose, setup.mjs (server configuration), accounts.mjs, certbot hook, local.sh
  nginx/            example site configuration
  pm2/              process file
scripts/deploy.sh   build and deploy over SSH
docs/               deployment and configuration guides, README images
```

## Credits and license

Lettero is released under the [MIT License](LICENSE). It relies on Stalwart, Mailu and many open-source libraries;
see [CREDITS.md](CREDITS.md). Security reports: see [SECURITY.md](SECURITY.md).
