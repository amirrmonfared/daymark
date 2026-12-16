# Assistant evaluation · 0.3.0

Evaluated 16 December 2026 on a fictional Berlin calendar at noon on Monday 16 March 2026. Every request starts with the same six events, two local calendars and a booking link. No customer data or private calendars enter the suite.

Two separate questions guide this suite, informed by [OpenAI's evaluation guidance](https://developers.openai.com/api/docs/guides/evaluation-best-practices) and [Anthropic's discussion of agent outcomes](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents).

- **Interpretation** requires every annotated field in the example to match, ignoring case. Labels cover selected fields. Extra fields are outside this metric. Invalid structured output counts as a miss.
- **Outcome** checks the answer or each offered change against the fixture, validates each proposal and compares the schedule before and after the request. A negative case may require an answer with no proposal. These checks cover selected properties of the result. They do not grade every word, title, omission or explanation.

## Results

The first 32 requests were used for development. Two subsequent sets of 12 were scored before adapting the resolver to each new set. The resolver changed between the two runs. Keep those columns separate.

| Interpreter | Matching annotated fields across 56 | First 12 new outcomes | Next 12 conversational outcomes | Final regression outcomes |
| --- | ---: | ---: | ---: | ---: |
| Local rules | n/a | 6/12 | 3/12 | 56/56 |
| OpenAI GPT-6.3 Astra | 52/56 | 9/12 | 11/12 | 56/56 |
| Anthropic Claude Opus 5.5 | 52/56 | 9/12 | 11/12 | 56/56 |
| Apple Intelligence | 22/56 | 6/12 | 10/12 | 56/56 |

The 0.2.0 resolver at [2c4cf8b](https://github.com/amirrmonfared/daymark/commit/2c4cf8bd7fd2a762a7bd528c508787e5f877a685) passed 10/32, 2/12 and 2/12 using its own validator and no interpreter. The current resolver passed all 56 after the fixes. All examples are now regression cases. A perfect replay score does not estimate accuracy on unseen schedules.

One scoring correction mattered. The initial expectation for `catchup` required a Friday 14:00 meeting even though an existing event occupies that hour. The original conversational scores were 3/12 for rules, 10/12 each for GPT and Claude and 9/12 for Apple. We corrected the expectation to require a blocked result and rescored the same outputs. The table shows the corrected scores.

The two cloud models labeled “strategy session” as focus, while the reference expected a meeting. Both got all annotated fields right in the conversational set, yet the original resolver showed unrelated items alongside the named Board review. We narrowed event matching. A separate browser test caught an inferred Work calendar from “architecture work” after the user renamed it. Calendar selection now requires explicit wording.

## Reproduce the checks

Run `npm run eval` after installing dependencies. It runs the rules and replays all 168 stored synthetic model results without calling an external service. Each record links to a fixture by ID and prompt digest. See [the grader](../evals/run.mjs), [development examples](../evals/requests.mjs), [additional examples](../evals/holdout.mjs), [conversational examples](../evals/challenge.mjs) and [model outputs](../evals/replays/).

The recorded cloud results used signed-in Codex and Claude Code clients with schema instructions and one successful request per example. Model names were checked in client metadata. Interrupted calls were retried. The Apple run used Daymark's compiled Swift helper. The clients differ in system context and structured-output enforcement. These results are single samples, not a controlled comparison of cost, latency or provider APIs.

A second live pass through Apple Intelligence on the same 56 examples again matched all annotated fields in 22 examples and passed 56 outcome checks. The table and committed replays use the first pass.

To sample the configured interpreter again, use `npm run eval:record`. For a configured remote provider, explicitly run `npm run eval:record -- --allow-cloud` to send all 56 synthetic prompts. API usage may incur charges. The command writes a new file under `test-results` and prints its scoring command. It never opens the calendar database. The live API adapters have request and response contract tests with simulated HTTP transports. Live API billing and model entitlement remain unverified.

## End-to-end coverage

| Journey | Checked behavior |
| --- | --- |
| First use | Pair a browser, save provider registrations, decline consent, connect two Google identities and one Microsoft identity, then sign out. |
| Multiple inboxes | Opt in independently, filter and search, pick a duration, inspect a reply, discard and turn mail off. |
| Calendar sync | Hide an account, mirror a Busy interval, simulate an outage, preserve the last calendar, retry, avoid duplicate publication and disconnect. |
| Owner planning | Create a meeting with a brand icon, review weekly choices, exclude a block, apply, undo, refine, recover from no fit, save preferences and invalidate a stale preview. |
| Guest booking | Try a template, pause and resume, check availability, switch time zone and clock format, go back without losing details, book and download a calendar receipt. |
| AI failure | Start with cloud processing off, opt in, simulate provider failure, fall back locally, refine and reload with cloud selection cleared. |

The interface suite uses the built application, isolated browser contexts, real local HTTP listeners and temporary SQLite databases. Google and Microsoft consent screens and provider responses are emulated. The tests do not establish live consent, tenant policy, deliverability or remote write behavior. Desktop and mobile refer to browser viewport sizes. Additional tests cover competing reservations, daylight saving transitions, iCalendar imports and 320 comparisons of free-time calculations with a separate quarter-hour grid.
