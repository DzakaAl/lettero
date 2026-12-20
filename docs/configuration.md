# Configuration

Lettero reads its settings from environment variables. In production, put them in `.env` in the app directory
(PM2 passes it to Node with `--env-file`). Start from [`.env.example`](../.env.example). The app refuses to start
with a clear message when a required variable is missing.

| Variable | Required | Description |
|---|---|---|
| `ORIGIN` | yes | Public URL of the app, e.g. `https://example.com`. Used for CSRF checks. |
| `MAIL_DOMAIN` | yes | Mail domain. A user may sign in with just the name part; `@MAIL_DOMAIN` is added. |
| `IMAP_HOST`, `IMAP_PORT` | yes | IMAP server, implicit TLS (usually `mail.example.com`, `993`). |
| `SMTP_HOST`, `SMTP_PORT` | yes | SMTP submission server, implicit TLS (usually `mail.example.com`, `465`). |
| `SESSION_KEY` | yes | 32 random bytes, base64 (`openssl rand -base64 32`). Encrypts passwords held in memory. Changing it signs everyone out. |
| `HOST`, `PORT` | no | Listen address of the Node server. Keep it on `127.0.0.1` behind nginx. |
| `BODY_SIZE_LIMIT` | no | Largest request body (attachments), e.g. `40M`. |
| `MAIL_BACKEND` | no | `stalwart` or `mailu`: which management API the admin pages use. Default `mailu`. |
| `STALWART_API_URL` | stalwart | Stalwart's HTTP admin listener, e.g. `http://127.0.0.1:8480`. |
| `STALWART_API_USER`, `STALWART_API_SECRET` | stalwart | A dedicated Stalwart account with the Admin role, used only by the app. |
| `MAILU_API_URL`, `MAILU_API_HOST`, `MAILU_API_TOKEN` | mailu | Mailu REST API URL, the Host header to send, and the API token. |
| `DATA_DIR` | no | Folder for small state files: `must-change.json`, `forwards.json`, `comments.json`. Default `./.data`. Back it up. |
| `DEV_INSECURE_TLS` | no | `1` accepts self-signed certificates. Ignored when `NODE_ENV=production`. |

## Notes

- Use a separate service account for `STALWART_API_USER` (for example `lettero-api@example.com`). Then people can
  change their own admin password without breaking the app. The account appears in the admin page; do not delete it.
- Users sign in with their real mail password. Stalwart rejects passwords that are easy to guess; the app shows
  Stalwart's message.
- Settings that Stalwart keeps (forwarding as Sieve, automatic replies as VacationResponse, aliases as mailing lists)
  work in any mail client too. Forward settings are also mirrored in `DATA_DIR/forwards.json` for the settings page.
