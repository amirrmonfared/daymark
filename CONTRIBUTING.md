# Contributing to Daymark

Small, focused changes are welcome. For a change to provider permissions, scheduling rules or persistence, explain the user-visible tradeoffs and the migration path first.

## Local development

Use Node.js 24.14 or newer. After cloning, install dependencies and build once.

```sh
npm ci --ignore-scripts
npm run build
npm start
```

Before starting, set `DAYMARK_DATA_DIR` to a separate private directory for development. Run `npm run pair` in another terminal with that same directory to open the owner UI. Keep real calendars and credentials out of fixtures. Rebuild after client changes. Restart after server or environment changes.

## Engineering conventions

- Describe the user-visible invariant and add a focused test first. Pass the clock or provider transport to the operation that uses it. Keep test state local to each fixture.
- Use strict TypeScript and [erasable syntax](https://nodejs.org/api/typescript.html). Name domain values once, infer wire types from schemas, validate untrusted data and handle each outcome explicitly. Preserve existing serialized values.
- Keep scheduling logic in plain functions. Components own interaction and rendering. HTTP handlers parse requests, authorize the caller and call an operation. Define small interfaces at the consumer when behavior varies. Keep SQLite in storage and provider-specific payloads in their adapters.
- Extend [both provider scenarios](tests/providers.test.mjs) for changes to shared sync behavior. Include incomplete results, retries and what the destination actually receives.
- Prefer a direct function to a single-implementation abstraction. Document a decision where its consequences are hard to infer. Keep setup, recovery and data-retention instructions current.

## Checks

```sh
npm run format
npm run check
npm run build
npm test
npm run eval
npx playwright install webkit
npm run test:ui
```

The check step runs Prettier, Biome and an import check over the runtime graph. The build runs the strict TypeScript compiler. For distribution changes run `npm run package` and `npm run test:package`. See [delivery](docs/delivery.md) for promotion and rollback.

Linux CI runs the same suite in WebKit and Chromium under Xvfb. To run the Chromium variant locally, install the Playwright Chromium runtime and use `DAYMARK_BROWSER=chromium npm run test:ui`.

Tests use temporary databases and synthetic events. Provider tests use stubbed HTTP responses. The browser suite uses isolated provider identities, local consent simulation and temporary databases. See [the evaluation report](docs/evaluations.md) for offline replay and optional model runs. The interface suite runs against real local listeners and exercises desktop and mobile layouts, booking, proposals, apply and undo. Use `DAYMARK_SCREENSHOTS=yes npm run test:ui` to generate additional preview images under `test-results/`.

## Pull requests

- State which workflow changes. Include reproducible steps and the checks you ran.
- Add a regression test for behavior changes. For layout changes, include light, dark and narrow-screen evidence using fictional data.
- Keep provider writes opt-in, preserve guest privacy and keep all proposed calendar changes reviewable.
- Never include an exported calendar, OAuth code, live booking URL, personal screenshot or private issue details in a public contribution.
- Use only material you have the right to contribute. Contributions are licensed under the [project MIT license](LICENSE). Document third-party licenses in [NOTICES.md](NOTICES.md).

Please be constructive and respectful in discussions. Use [the security policy](SECURITY.md) for private reports.
