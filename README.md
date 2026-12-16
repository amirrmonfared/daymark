# Daymark

[![CI](https://github.com/amirrmonfared/daymark/actions/workflows/ci.yml/badge.svg)](https://github.com/amirrmonfared/daymark/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-5456ed)](LICENSE)
[![Node](https://img.shields.io/badge/node-24.14%2B-257a47)](package.json)

A self-hosted calendar for people working across several calendars and inboxes. See your week, protect time for deep work and give guests a way to book around your existing commitments.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dark.png">
  <img alt="Daymark showing an executive's work, advisory, personal and focus blocks in a five-day week" src="docs/week.png">
</picture>

## Run locally

Use Node.js 24.14 or newer and npm. No provider account, AI subscription or API key is required.

```sh
git clone https://github.com/amirrmonfared/daymark.git
cd daymark
npm ci --ignore-scripts
npm run build
npm start
```

In a second terminal in the same folder, run `npm run pair`. Enter the single-use code at [your calendar](http://127.0.0.1:4178) within five minutes. Your browser stays paired for 30 days. Use `npm run revoke` to sign out all paired browsers.

Start with **New event**, import an `.ics` file from **Settings**, or ask Daymark to “Find 90 minutes tomorrow morning.” The first run creates empty Work and Personal calendars. The screenshots use fictional data.

**Use a trusted single-user machine.** Browser pairing protects the local owner API. Anyone with access to the data directory can still administer the calendar. Never expose port 4178. Only the separate guest listener on port 4179 is designed for [sharing links over HTTPS](docs/hosting.md).

## What you can do

| Workflow | How it works |
| --- | --- |
| Plan the week | Switch between day, workweek, seven days and agenda. Drag an event to preview a move. Pin important appointments and search by title, notes or guests. |
| Protect focus | Set hours, buffers and a weekly target. Compare two levels of focus coverage when time allows. Remove blocks individually or schedule prep before a meeting. |
| Connect accounts | Set up Google and Microsoft in **Calendars & sync** and connect multiple identities. Each contributes its primary calendar. Mail and write access are independent choices. |
| Separate work and home | Choose which calendars affect availability and which destinations receive a private Busy copy. Hiding an event does not make that time bookable. |
| Triage requests | Review up to ten starred Gmail or flagged Outlook inbox messages per connected account. Turn a thread into a proposed meeting and preview a reply. |
| Share availability | Make reusable or single-use links with buffers. Guests choose in their own zone, book against the latest schedule and download an iCalendar receipt. |

### Review before applying

Ask “Find 75 minutes tomorrow morning for architecture work.” Choose a time, then refine it with “45 minutes after 2pm on Personal.” Compare **Current** with **Proposed** and apply your selection. The latest owner edit can be undone until a subsequent change supersedes it.

![A 75-minute focus proposal with two options, displayed on the live calendar](docs/proposal.png)

The build attempts to compile a Swift helper on macOS. With Apple Intelligence available, it uses the on-device Foundation Models framework. You can also configure a local Ollama model. Without a model, common English scheduling commands use built-in rules. Only the typed request goes to the selected interpreter. The interpreter gets no access to calendar tools. [Optional OpenAI and Anthropic adapters](docs/connections.md#optional-cloud-interpretation) require server configuration and a separate choice in the assistant.

### Inside the calendar

Pick an event icon, compare durations and see the end time before saving. Use **Week in review** for the mix of meetings and deep work. The striped bars in **Focus time** show what could fit before anything moves.

| [Event editor](docs/event-editor.png) | [Focus forecast](docs/focus-rules.png) |
| --- | --- |
| ![Event editor with Google Meet icon, attendee and agenda fields](docs/event-editor.png) | ![Focus hours and a preview of the week](docs/focus-rules.png) |

### Booking pages

![Guest booking page with available slots in the visitor's time zone](docs/booking.png)

Booking links work on the host machine by default. Share them externally only after configuring the guest origin. The owner can inspect why a time is unavailable. Guests see open slots, the meeting name, duration, host name and time zone.

## Scope of this release

Daymark is an early single-owner application. Local events, availability rules, activity, bookings and settings persist in SQLite. There are no seeded meetings, shared accounts or hosted service.

- Provider sync uses a rolling window from 30 days ago through 90 days ahead. Edit imported meetings at their source. Daymark can publish its own events and Busy copies to destinations you explicitly enable. The integration suite uses simulated provider responses. Test live access with a spare account before enabling writes on a primary calendar.
- The inbox is a scheduling queue. Daymark sends no email or invitations and creates no video conferences. Share a meeting link separately.
- Calendar imports are snapshots. Recurrences become individual events. The app does not continually re-expand uploaded files.
- Keep the service running for polling and bookings. Concurrent local bookings are checked against one database. Independent providers cannot participate in that same transaction.

## Guides

- [Plan your week and refine a proposal](docs/assistant.md)
- [Connect Google, Microsoft and optional AI providers](docs/connections.md)
- [Review the assistant evaluation results and limitations](docs/evaluations.md)
- [Share guest pages, back up data and recover](docs/hosting.md)
- [Install a verified build or roll back](docs/delivery.md)
- [Engineering plan and acceptance criteria](docs/engineering-plan.md)
- [Architecture and scheduling rules](docs/architecture.md)
- [Contribute and run the test suite](CONTRIBUTING.md)
- [Report a security issue](SECURITY.md)

## License

The project is released under the [MIT License](LICENSE). See [third-party notices](NOTICES.md) for bundled assets and dependencies.
