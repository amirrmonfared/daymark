# Security policy

Daymark is intended for a single owner on a trusted device. Security fixes target the current main branch.

## Private reports

Use [GitHub private vulnerability reporting](https://github.com/amirrmonfared/daymark/security/advisories/new) when available. If it is unavailable, open a public issue asking for a private reporting channel without including details. Please avoid public disclosure until a fix is available. Redact personal data, credentials, calendar records and real booking links.

## Operating assumptions

- The owner listener binds to loopback. Pairing is enabled by default. A code is single-use, expires after five minutes and is replaced when a new one is issued. Sessions expire after 30 days. Only digests are stored in SQLite. Use `npm run revoke` to invalidate outstanding codes and sessions.
- Never expose the owner listener on a network or route it through a proxy. The browser cookie uses HttpOnly and SameSite=Lax on loopback HTTP. Browser cookies are shared across ports on the same hostname. Trust the host and local services. `DAYMARK_ACCESS=local` deliberately removes the pairing requirement for all local callers.
- Expose only the guest listener through a dedicated HTTPS origin. Anyone with an active scheduling link can book. No identity check or email verification is performed.
- Calendar contents, guest details, activity and selected mail previews are stored in SQLite. Calendar records are readable by anyone with database access. OAuth refresh tokens and app registrations saved in the UI are encrypted using AES-256-GCM with a key stored in the same private data directory. Someone who can read the entire directory can recover the tokens. Protect local storage, backups and the environment file.
- The authorization flow uses [PKCE and single-use state](https://www.rfc-editor.org/rfc/rfc9700.html) scoped to the initiating browser session and redirect URI, with a ten-minute lifetime. Complete it in the same browser and hostname.
- Review provider permissions before connecting. Start with read-only access. Revoke access at the provider if an authorization is no longer needed.
- The optional model receives the request you type. By default cloud interpretation is off. A remote adapter requires explicit server configuration and a provider selection in the assistant. Credentials stay on the server. Review the provider’s logging, retention and billing terms before enabling it. Avoid sensitive prompts. Structured model output is untrusted and cannot apply calendar changes directly.

See [hosting and backups](docs/hosting.md) for the deployment boundary.
