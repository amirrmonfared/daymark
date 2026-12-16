# How Daymark works

Daymark runs as one Node.js process. React renders the calendar. SQLite stores one owner's schedule and persistent provider mappings. Both HTTP listeners bind to loopback. The guest listener has no owner routes. No external service is needed to start.

## Scheduling

- [The shared model](../src/model.ts) holds civil dates as integer days from a Monday and times as minutes in the owner's IANA zone. The [time adapter](../server/time.ts) uses Temporal at provider and guest boundaries. New appointments with ambiguous or missing local endpoints are rejected.
- An event blocks its own destination, every checked calendar and relevant Busy destinations. Visibility is separate. A failed required calendar prevents new proposals and bookings. Local Busy copies are computed projections. The unified grid shows originals once.
- Weekly focus planning tries one additional block per weekday between 09:00 and 18:00. A shortfall is shown if the target will not fit. Meeting preparation looks for an uninterrupted opening before the selected meeting. Inbox review can offer to move a flexible focus block when that would make room.
- [The interpreter](../server/intent.ts) receives a typed prompt and produces a validated intent. [The assistant](../src/assistant.tsx) combines that intent with explicit dates, durations and clock times. A proposal remains in the browser until applied. Model failures fall back to built-in rules.
- Links allow half-hour starts on weekdays in the next 14 calendar days, with at least an hour's notice and a configurable buffer. Booking rechecks the active link, its rules, provider availability and exact UTC start. It stores a pinned appointment and consumes a one-off link in one schedule update.

## Persistence and sync

[The store](../server/store.ts) uses a versioned schedule document. Writes compare the expected version in SQL. An outdated edit returns a conflict. The owner sees the latest 30 activity records and can undo the most recent owner edit. A guest booking, connection change or substantive provider refresh clears the undo snapshot. A freshness-only poll does not.

[The connectors](../server/providers.ts) use OAuth authorization codes, PKCE, single-use state and refresh tokens. They refresh primary calendars about every three minutes while running. They pull expanded events from 30 days ago through 90 days ahead. A booking rechecks connected providers before confirmation. Calendar reads and mail reads have separate failure handling.

A destination with write access receives locally authored titles and times assigned to it, and Busy intervals from configured source calendars. Every managed copy has a destination ID, source item ID, remote event ID, date and content fingerprint. Imported provider meetings are read-only. Copies are excluded from later imports to prevent loops. A failed calendar read defers outbound reconciliation. Successful polling reconciles changed or removed copies in the active window. Historical copies stay in place as the window advances.

The app owns its published copies. Edit them in Daymark. Edits or deletions of those copies at the provider may not be detected. There is no distributed transaction across providers. An external booking can still arrive between a successful refresh and a provider write. Check sync status and review overlaps after extended downtime.

## Boundaries

The [HTTP layer](../server/http.ts) serves the same static bundle on both listeners, without embedding any user records. Only the owner API returns private state. Guest API responses include presentation metadata, available starts and a rules fingerprint. No owner endpoint accepts a public link as authorization. The owner app intentionally trusts local OS users. See [the security policy](../SECURITY.md) before choosing a host.
