# Connections

Local calendars work immediately. Each provider requires your own OAuth web application. Register the redirects on the machine that runs Daymark. There is no shared OAuth service.

Pair the browser, then open **Calendars & sync → Add calendar** and choose **Set up Google Calendar** or **Set up Microsoft Outlook**. Copy the redirect URI exactly as shown. Complete the steps below in the same browser. Save the client ID and secret on the setup screen. Daymark encrypts the saved pair on this host. Saving makes **Connect** available immediately. Each identity still requires separate consent. One registration per provider can serve several identities.

Alternatively, set both environment variables for a provider in a private `.env` using [the example](../.env.example) and restart. A complete environment pair takes precedence over a saved registration and disables browser edits for that provider. If you change the owner port or hostname, update the redirect URI too. Changing an app registration can invalidate old grants. Disconnect affected accounts first. Use the settings button next to a configured provider to replace or remove stored credentials.

## Google Calendar and Gmail

1. Create a Google Cloud project, enable the Calendar API, and enable the Gmail API only if you want inbox access.
2. Configure consent and add your account as a test user if applicable. Create a **Web application** OAuth client using [Google's server-side OAuth guide](https://developers.google.com/identity/protocols/oauth2/web-server).
3. Add `http://127.0.0.1:4178/oauth/calendar` as an authorized redirect URI. Save the client ID and secret in Daymark or set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. In Daymark, choose **My calendars → + → Connect Google Calendar**. Start with read-only access. Select the account and approve the displayed scopes. Repeat for another identity.

The client requests email identity and `calendar.events.readonly`, or `calendar.events` for writes. Optional `gmail.readonly` permits reading mail. Daymark asks for the first ten messages carrying both INBOX and STARRED labels and fetches sender, subject and available snippets. Google may require renewed consent or verification depending on the project and audience.

See [calendar scopes](https://developers.google.com/workspace/calendar/api/auth), [calendar event listing](https://developers.google.com/workspace/calendar/api/v3/reference/events/list) and [Gmail message retrieval](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/get).

## Microsoft Outlook

1. In Microsoft Entra, register an app for the organizational and personal accounts you intend to use. The current connector uses the common authority. Check your organization's consent policy.
2. Configure a **Web** redirect for `http://127.0.0.1:4178/oauth/outlook`. Microsoft documents loopback HTTP configuration through the application manifest in its [redirect URI guide](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url). Use the exact scheme, port and path.
3. Add delegated `User.Read`, `offline_access` and `Calendars.Read`. Enable `Calendars.ReadWrite` for publishing and `Mail.Read` for the inbox only if needed. Save the application ID and secret value in Daymark or set `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET`. Use the value shown when creating the secret.
4. Choose **My calendars → + → Connect Microsoft Outlook**. Choose mail or write access before connecting. Repeat for each additional account.

Daymark uses [delegated authorization](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow), [calendarView](https://learn.microsoft.com/en-us/graph/api/user-list-calendarview?view=graph-rest-1.0) and optional [flagged inbox messages](https://learn.microsoft.com/en-us/graph/api/user-list-messages?view=graph-rest-1.0).

## How to verify a connection

1. Check the last sync time under **Manage sync**. Confirm that a known timed event appears in the right zone. Use **Sync now** for a manual refresh.
2. Add another account. Check **Check availability before booking** for each source you want to protect. Show and hide calendars independently.
3. For cross-calendar writes, connect the destination with **Allow calendar writes**. Under the source, enable the destination in **Mirror as Busy**. Check a harmless test event in the destination before relying on this setup. Enable the reverse direction separately if needed.
4. For mail, star or flag an inbox message. Refresh and open **Inbox**. The initial proposed duration is 30 minutes. Confirm details with the sender separately.

Reauthorize the same email to update permissions. A provider may retain previously granted permissions until you revoke consent. To remove mirrored blocks, switch off the route and wait for a successful sync before disconnecting. Disconnect removes the saved connection, removes imported items and pauses links for that destination. Existing copies on the disconnected provider remain there. Review provider permissions to revoke access as well.

## Local interpretation

On a compatible Mac with Swift, the build tries to compile [the Apple helper](../scripts/Intent.swift). Run `dist/daymark-intent --check` to check availability. The assistant shows the selected engine.

For [Ollama](https://docs.ollama.com/api/chat), run a locally installed model that supports structured responses on `127.0.0.1:11434`. Set `DAYMARK_OLLAMA_MODEL` to its exact name and restart. This takes precedence over Apple Intelligence. Choose a local model if requests must remain on the device. Review your model server's logging and network settings.

Try “Brief me on today”, “Reserve 75 minutes tomorrow morning for architecture work”, “Plan my focus goal next week”, or “Offer times for an intro call”. Review dates and amounts before applying. Ambiguous language and multiple requests in one prompt can be misinterpreted.

## Optional cloud interpretation

By default, Daymark never calls OpenAI or Anthropic. To enable one, set `DAYMARK_AI_PROVIDER` to `openai` or `anthropic`, set `DAYMARK_AI_MODEL` to a model available to your API account that supports structured responses, and supply `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` for that provider in the server environment. Restart Daymark. Do not put keys in a browser field, commit them or include them in an issue. A signed-in desktop client does not configure this API access.

With a cloud provider configured, the assistant starts with **Local rules**. Select the checkbox naming the provider to allow new typed prompts to go there while the panel remains open. Reloading clears that selection. Turn it off at any time. A configured cloud provider takes precedence over the local model. Remove `DAYMARK_AI_PROVIDER` and restart to restore normal on-device model selection.

The server sends the typed prompt with fixed instructions and a response schema. It does not attach calendar records, mail, app credentials or prior turns. Anything you type can itself be sensitive. No tools are exposed. A returned title must be grounded in the request. The browser independently computes the times. Refinements, the daily brief, inbox proposals and weekly plans run locally.

The adapters use [OpenAI Responses structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs) with `store: false` or [Anthropic Messages structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs). Check the provider's data policies, model support and pricing before enabling one. A timeout, refusal or invalid result falls back to local rules. Review every proposed destination, title and time before applying.
