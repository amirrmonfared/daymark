# Contributing to Daymark

Small, focused changes are welcome. For a change to provider permissions, scheduling rules or persistence, explain the user-visible tradeoffs and the migration path first.

## Local development

Use Node.js 24.14 or newer. After cloning, install dependencies and build once.

```sh
npm ci
npm run build
npm start
```

Set `DAYMARK_DATA_DIR` to a separate private directory for development. Keep real calendars and credentials out of fixtures. Rebuild after client changes. Restart after server or environment changes.

## Checks

```sh
npm run format
npm run check
npm run build
npm test
npx playwright install webkit
npm run test:ui
```

Linux CI runs the same suite in WebKit and Chromium under Xvfb. To run the Chromium variant locally, install the Playwright Chromium runtime and use `DAYMARK_BROWSER=chromium npm run test:ui`.

Tests use temporary databases and synthetic events. Provider tests use stubbed HTTP responses. The interface suite runs against real local listeners and exercises desktop and mobile layouts, booking, proposals, apply and undo. Use `DAYMARK_SCREENSHOTS=yes npm run test:ui` to generate additional preview images under `test-results/`.

## Pull requests

- State which workflow changes. Include reproducible steps and the checks you ran.
- Add a regression test for behavior changes. For layout changes, include light, dark and narrow-screen evidence using fictional data.
- Keep provider writes opt-in, preserve guest privacy and keep all proposed calendar changes reviewable.
- Never include an exported calendar, OAuth code, live booking URL, personal screenshot or private issue details in a public contribution.
- Use only material you have the right to contribute. Contributions are licensed under the [project MIT license](LICENSE). Document third-party licenses in [NOTICES.md](NOTICES.md).

Please be constructive and respectful in discussions. Use [the security policy](SECURITY.md) for private reports.
