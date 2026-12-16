# Planning a week with Daymark

The assistant proposes edits. You control which changes reach the calendar. No prompt, plan or inbox action sends invitations or mail.

## A founder's week

1. Connect the calendars that hold your commitments. In **Calendars & sync**, leave availability checks on for a personal calendar even if you hide it. Enable **Mirror as Busy** only for calendars that should receive occupied times.
2. Open **Focus time**. Set a weekly target, preferred length, working window, buffer and morning or afternoon preference. The striped bars preview additional time that could fit. Existing focus is solid. Select **Save & review** to see a plan.
3. Compare one block per weekday with the additional coverage option when offered. Uncheck any block you want to leave out. The projected total, calendar preview and applied changes use the same selection.
4. Ask “Find 90 minutes tomorrow before noon for the investor memo.” Pick a proposed time or type “45 minutes after 2pm on Personal” in **Refine plan**. “30 minutes later” moves the start. “30 minutes” changes the duration. Use **Undo refinement** to return to the last proposal.
5. Check the calendar name, publication status, any Busy destinations and time zone. Compare **Current** with **Proposed**. **Discard plan** leaves the calendar unchanged. **Apply plan** saves the selected edits. Use **Activity** to undo the latest eligible change.

Plans live in the current page. Reloading discards them. If events or scheduling rules change during review, make a new plan. Earlier edits, provider changes and guest bookings can make undo unavailable. Undo cannot recall information a provider has already received.

## Other useful requests

| Request | Expected result |
| --- | --- |
| “How much focus time do I have this week?” | A breakdown of meetings, focus, overlap, goal shortfall and remaining openings. |
| “When is Board review this week?” | Events with the supplied title. |
| “Am I free tomorrow at 4pm?” | A read-only answer for 30 minutes by default. Include a duration to change it. |
| “Move Design to Thursday between 1pm and 3pm” | Options that retain the event duration. Duplicate titles require a choice. |
| “Prepare for Board review” | A proposed block before the meeting. Pinned meetings stay put. |
| “Offer times Friday afternoon” | A draft from an active scheduling link. Copy times to share them yourself. |

The planning window defaults to 09:00–18:00 in the calendar zone. Suggestions need 15 minutes of notice. Morning ends at noon, afternoon begins at 13:00. A deadline limits the end of the block. “After” sets the earliest allowed start. Weekly availability uses weekdays, while meeting and focus totals include all seven days. Overlapping meetings count once toward occupied time. Booking links have separate hours, buffers and a one-hour notice rule.

Requests work best with one action, a weekday and a clock time in the host zone. Use the event editor for a specific date. Recurring edits, cross-zone prompt conversion, external invitations and automatic replies are outside the assistant's scope. Some German day and duration words are recognized. The interface and primary request language are English.

## How the design was chosen

| Evidence | Decision in Daymark |
| --- | --- |
| [Reclaim Chat](https://help.reclaim.ai/en/articles/17124965-reclaim-chat-overview-ai-assistant-for-your-calendar) describes staged changes, a review step and removing individual updates. | Show the changed blocks on the calendar and let the owner trim a weekly proposal. Leave meeting and inbox changes that depend on each other together. |
| [Morgen's Planner](https://www.morgen.so/guides/plan-your-day-using-the-ai-planner) uses time frames, priorities and availability. | Keep one editable set of planning hours and a soft preference. Preserve the distinction between hiding a calendar and making its time bookable. |
| [Sunsama daily planning](https://help.sunsama.com/docs/usage-guides/daily-planning/) supports review, adjustment and undo. | Show the gap a proposal uses, the shortfall against the goal and a way to undo a refinement before saving. |
| [CalConflictBench](https://aclanthology.org/2026.acl-long.1547/) studies adapting to conflicts over time. | Persist explicit preferences. Recheck the schedule when a plan is applied. Long-term preference learning remains untested. |

These are comparisons of documented workflows. We have no head-to-head evidence of time saved or user preference. For a usability pilot, measure time to the first acceptable plan, unwanted edits, corrections per plan and recovery after a change. Use the same calendar and task for each product.

See [model setup](connections.md) and [the evaluation report](evaluations.md).
