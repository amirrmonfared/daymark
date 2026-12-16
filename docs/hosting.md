# Running Daymark

The owner interface and guest pages are different HTTP servers on IPv4 loopback. Keep the owner private. The application assumes a single trusted user and one running server per data directory.

| Setting | Default | Purpose |
| --- | --- | --- |
| `DAYMARK_PORT` | `4178` | Owner interface and OAuth callback |
| `DAYMARK_GUEST_PORT` | `4179` | Booking pages and availability API |
| `DAYMARK_PUBLIC_ORIGIN` | unset | Full HTTPS guest origin without a trailing slash |
| `DAYMARK_DATA_DIR` | `~/.local/share/daymark` | SQLite database and connection key |
| `DAYMARK_OWNER` | My calendar | Initial display name shown to guests |
| `DAYMARK_ZONE` | System IANA zone | Stored when the database is created |

The host zone remains fixed to preserve wall-clock appointments. Changing the environment does not migrate an existing calendar. Change your display name in **Settings**.

## Sharing booking links

1. On a host you control, point a dedicated hostname to an HTTPS reverse proxy. Route it exclusively to the guest port. Preserve the hostname and disable caching. Keep port 4178 private.
2. Set `DAYMARK_PUBLIC_ORIGIN=https://book.example.org` in `.env` using your own hostname. Restart Daymark.
3. Create a one-off link and check it in another time zone before sharing. Only share the guest URL. Anyone with an active link can reserve an available slot. Identity and email ownership are not verified. Pause the link to stop new bookings.

For example, a [Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) site on the same host can use this configuration after DNS is ready.

```caddyfile
book.example.org {
    reverse_proxy 127.0.0.1:4179
}
```

Treat URLs as sensitive. Avoid logging booking URLs or request bodies. Configure appropriate proxy limits for your deployment. Daymark provides only a small, process-wide request limit. A sleeping laptop cannot serve bookings. Use a continuously running host for continuous availability.

## Backup and recovery

1. Stop the service and copy the entire private data directory, including `connections.key` and any SQLite journal files, to protected storage. Keep the OAuth configuration separately. Do not copy this directory into a repository.
2. To restore, stop Daymark and restore the whole directory together. Restrict its permissions to your OS account. Verify your provider settings before restarting. Avoid running two instances against the same connected accounts.
3. Start the server and verify your calendar, rules and connection status. An old backup can contain stale provider IDs. Review the remote calendars before resuming writes.

For a portable snapshot, export each calendar from **Settings**. Exports contain times and titles, including redacted Busy projections. They omit contacts, notes, settings, booking links and provider credentials. Importing an export does not restore the full database.

## Import limits

Import into a local calendar. Up to 5,000 entries per upload and 30,000 in total are supported. Skipped and moved recurrences are expanded within the import window from 30 days ago through 365 days ahead. Subdaily recurrence rules are unsupported. Daymark skips cancelled and transparent events, splits overnight events at midnight and deduplicates entries with matching source ID, start time, day and destination. Changed start times may create separate entries. Review the result before enabling mirroring.
