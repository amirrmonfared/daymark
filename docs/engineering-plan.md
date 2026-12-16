# Engineering plan

The first production boundary is one person, one host and one calendar database. The system should stay small enough for a contributor to run with Node, npm and an empty directory.

## Decisions and acceptance criteria

| Order | Change | Evidence required |
| --- | --- | --- |
| 1 | Extract a shared calendar model and wire schemas. Preserve the existing keys and stored calendar IDs. | A saved schedule opens unchanged. Invalid responses are rejected at the boundary. The browser build cannot import server code. |
| 2 | Give edits, availability, OAuth, sync and storage separate owners. Inject the clock and provider transport at the point of use. | The same booking rules work in two time zones in one process. Concurrent reservations yield one winner. A failed provider read never triggers deletion of copies. |
| 3 | Isolate Google and Microsoft behind one calendar interface. Keep mail and publishing separately consented. | Each adapter passes the same read, write, retry, redaction and disconnect scenarios. New providers require a capability declaration, fixtures and operator instructions. |
| 4 | Protect local administration, isolate guest requests and limit the data that leaves the host. | Pairing, expiry, logout and denied access are tested independently from the guest workflow. No OAuth secrets appear in API responses or release bundles. |
| 5 | Verify the distribution a user actually installs. | Clean build, static checks, application tests, Chromium, WebKit and an installed-package smoke test pass on the same revision. Release promotion verifies the same bytes. |

## Constraints

Keep a single TypeScript runtime and one SQLite writer. Domain decisions belong to plain functions. Components render the result and handle interaction. The backend checks every mutation against current state. Introduce a port where implementations vary or an operation crosses a trust boundary. Keep each consumer's contract as small as the behavior it needs.

Preserve compatibility with the first database and environment variables. New storage is additive. Do not silently relocate data, change provider scopes or send invitations. Keep local-only operation usable without provider credentials. Put provider writes behind an explicit choice and stop reconciliation on a partial read.

## Verification outside CI

Use disposable provider accounts to verify consent, time zones, recurrence exceptions, token renewal, revocation and reconnection. Compare private Busy copies with the source, move and delete the test event, then remove the route. Record only outcomes and the tested version. Automated fixtures cannot establish account policy, granted scopes or production delivery.

Before an upgrade, stop the owner process and back up the data directory. Validate the candidate against a temporary directory, then switch the application. Check the calendar and connection status. If the upgrade fails, stop it and restore the previous application and matching backup. Never run two writers against the same directory.

## Deferred decisions

Keep polling while imports fit the documented window. Revisit provider delta feeds if measured latency or quotas require it. Consider a separate account model for secondary calendars when the first workflow requires per-calendar permissions. Hosted multi-user administration, arbitrary connector plugins and invitation sending require separate product and trust decisions.
