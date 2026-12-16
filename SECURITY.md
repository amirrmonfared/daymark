# Security policy

Daymark is intended for a single owner on a trusted device. Security fixes target the current main branch.

## Private reports

Use [GitHub private vulnerability reporting](https://github.com/amirrmonfared/daymark/security/advisories/new) when available. If it is unavailable, open a public issue asking for a private reporting channel without including details. Please avoid public disclosure until a fix is available. Redact personal data, credentials, calendar records and real booking links.

## Operating assumptions

- The owner listener has no authentication. Software or other users on the same host can interact with it. Never expose it on a network or forward it through a proxy.
- Expose only the guest listener through a dedicated HTTPS origin. Anyone with an active scheduling link can book. No identity check or email verification is performed.
- Calendar contents, guest details, activity and selected mail previews are stored in SQLite. OAuth refresh tokens are encrypted separately with a key in the same private data directory. Someone who can read the entire directory can recover the tokens. Protect local storage, backups and the environment file.
- Review provider permissions before connecting. Start with read-only access. Revoke access at the provider if an authorization is no longer needed.
- The optional model receives the request you type. Avoid sensitive prompts when using a model server whose configuration you have not verified.

See [hosting and backups](docs/hosting.md) for the deployment boundary.
