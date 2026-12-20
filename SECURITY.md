# Security

Please do not open a public issue for a security problem. Report it privately through GitHub:
**Security → Report a vulnerability** on this repository. You will get an answer within a few days.

## How Lettero handles credentials

- The browser only receives an opaque, HttpOnly session cookie. The user's mail password is kept encrypted in server
  memory for the length of the session and is never written to disk or logs.
- Login attempts are rate-limited per visitor IP and per address.
- HTML mail is sanitized and remote images are blocked until the user allows them.
- Admin pages check the admin role on the server for every request.
- Secrets (`SESSION_KEY`, the backend API credentials) live only in `.env`, which is never committed.
