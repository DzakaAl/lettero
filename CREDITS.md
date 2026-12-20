# Credits

Lettero stands on the work of other open-source projects. Thank you to their authors and maintainers.

## Mail servers

Lettero is a client: it talks to the mail server over IMAP, SMTP and the server's management API. It does not
include or modify the server's code.

| Project | Used for | License |
|---|---|---|
| [Stalwart Mail Server](https://github.com/stalwartlabs/stalwart) | Recommended mail server (IMAP, SMTP, spam filter, accounts API) | AGPL-3.0 (or Stalwart's commercial license) |
| [Mailu](https://github.com/Mailu/Mailu) | Alternative supported backend | MIT |
| [GreenMail](https://github.com/greenmail-mail-test/greenmail) | Test mail server for the integration tests | Apache-2.0 |

## Libraries

| Package | Used for | License |
|---|---|---|
| [ImapFlow](https://github.com/postalsys/imapflow) | IMAP client | MIT |
| [Nodemailer](https://github.com/nodemailer/nodemailer) | Sending mail over SMTP | MIT-0 |
| [Mailparser](https://github.com/nodemailer/mailparser) | Parsing messages and attachments | MIT |
| [sanitize-html](https://github.com/apostrophecms/sanitize-html) | Cleaning HTML mail before display | MIT |
| [SvelteKit](https://github.com/sveltejs/kit) and [Svelte](https://github.com/sveltejs/svelte) | App framework and UI | MIT |
| [Vite](https://github.com/vitejs/vite) | Build tool | MIT |
| [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) | Styling | MIT |
| [Vitest](https://github.com/vitest-dev/vitest) | Tests | MIT |
| [TypeScript](https://github.com/microsoft/TypeScript) | Type checking | Apache-2.0 |

The full list of installed packages and their licenses is in `package-lock.json` (`npx license-checker --summary`).
