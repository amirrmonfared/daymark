import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { check, Problem, Store } from './store.ts'
import { today, iso, uid, type Entry, type Account, type Message, type Snapshot } from '../src/model.ts'
import { instant, interval, split } from './time.ts'

type Provider = 'calendar' | 'outlook'
const ENV = process.env
const graph = 'https://graph.microsoft.com/v1.0/me'
const google = 'https://www.googleapis.com'
const ms = 'https://login.microsoftonline.com/common/oauth2/v2.0/'
const gmail = 'https://gmail.googleapis.com/gmail/v1/users/me/messages'
const digest = (v: string) => createHash('sha256').update(v).digest('hex')
const random = () => randomBytes(32).toString('base64url')
const googleEvents = google + '/calendar/v3/calendars/primary/events'
const googleId = 'https://www.googleapis.com/auth/'
export const connectInput = z.object({
  provider: z.enum(['calendar', 'outlook']),
  write: z.boolean(),
  mail: z.boolean(),
})
type Request = z.infer<typeof connectInput>
type Pending = Request & { verifier: string; expires: number; redirect: string }
function config(provider: Provider) {
  const isGoogle = provider === 'calendar'
  const env = isGoogle ? 'GOOGLE' : 'MICROSOFT'
  return {
    client_id: ENV[env + '_CLIENT_ID'] || '',
    client_secret: ENV[env + '_CLIENT_SECRET'] || '',
    auth: isGoogle ? 'https://accounts.google.com/o/oauth2/v2/auth' : ms + 'authorize',
    token: isGoogle ? 'https://oauth2.googleapis.com/token' : ms + 'token',
  }
}
export function configured(provider: Provider) {
  const c = config(provider)
  return Boolean(c.client_id && c.client_secret)
}
async function exchange(provider: Provider, grant: Record<string, string>) {
  const { token, client_id, client_secret } = config(provider)
  const r = await fetch(token, {
    method: 'POST',
    body: new URLSearchParams({ client_id, client_secret, ...grant }),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  })
  check(r.ok, 'Provider authorization failed. Check your app settings and reconnect.', 502)
  return z
    .object({ access_token: z.string().min(1), refresh_token: z.string().min(1).optional() })
    .parse(await r.json())
}

export class Connections {
  pending = new Map<string, Pending>()
  begin(body: unknown, origin: string) {
    const req = connectInput.parse(body)
    const { provider, mail, write } = req
    check(configured(provider), 'Add the provider credentials to .env and restart.')
    const { auth, client_id } = config(provider)
    const scopes =
      provider === 'calendar'
        ? [
            googleId + 'userinfo.email',
            googleId + 'calendar.events' + (write ? '' : '.readonly'),
            ...(mail ? [googleId + 'gmail.readonly'] : []),
          ]
        : [
            'offline_access',
            'User.Read',
            write ? 'Calendars.ReadWrite' : 'Calendars.Read',
            ...(mail ? ['Mail.Read'] : []),
          ]
    const redirect = origin + '/oauth/' + provider,
      verifier = random(),
      state = random()
    for (const [k, v] of this.pending) if (v.expires < Date.now()) this.pending.delete(k)
    this.pending.set(state, { ...req, redirect, verifier, expires: Date.now() + 600000 })
    const query = new URLSearchParams({
      client_id,
      redirect_uri: redirect,
      response_type: 'code',
      scope: scopes.join(' '),
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    })
    if (provider === 'calendar') {
      query.set('access_type', 'offline')
      query.set('prompt', 'select_account consent')
    }
    return { url: auth + '?' + query }
  }
  async finish(db: Store, url: URL) {
    const state = url.searchParams.get('state') || ''
    const req = this.pending.get(state)
    this.pending.delete(state)
    const code = url.searchParams.get('code')
    check(
      req && req.expires > Date.now() && req.redirect === url.origin + url.pathname && code,
      'Authorization expired or cancelled. Try connecting again.',
    )
    const tokens = await exchange(req.provider, {
      code,
      grant_type: 'authorization_code',
      code_verifier: req.verifier,
      redirect_uri: req.redirect,
    })
    check(tokens.refresh_token, 'No offline access granted. Reauthorize this account.')
    const get = client(tokens.access_token)
    const who = await get(
      req.provider === 'calendar'
        ? google + '/oauth2/v2/userinfo'
        : graph + '?$select=mail,userPrincipalName',
    )
    const address = z.email().parse(who.email || who.mail || who.userPrincipalName)
    const p = db.read()
    const old = p.snapshot.accounts.find(
      (a) => a.provider === req.provider && a.address.toLowerCase() === address.toLowerCase(),
    )
    check(old || p.snapshot.accounts.length < 40, 'Calendar limit reached.')
    if (old?.write && !req.write)
      check(
        !db.db.prepare('SELECT item FROM copies WHERE account=? LIMIT 1').get(old.id),
        'Remove shared copies before downgrading write access.',
      )
    const a: Account = {
      id: old?.id || uid(),
      name: old?.name || address.split('@')[0],
      address,
      provider: req.provider,
      tone: old?.tone || 'mint',
      online: false,
      checks: old?.checks ?? true,
      show: old?.show ?? true,
      mirrorTo: old?.mirrorTo || [],
      write: req.write,
      inbox: req.mail,
      mailGranted: req.mail,
    }
    db.db.exec('BEGIN IMMEDIATE')
    try {
      db.setToken(a.id, { address, provider: req.provider, refresh: tokens.refresh_token })
      const accounts = p.snapshot.accounts
        .filter((b) => b.id !== a.id)
        .map((b) => (req.write ? b : { ...b, mirrorTo: b.mirrorTo.filter((id) => id !== a.id) }))
        .concat(a)
      db.write(
        p,
        { ...p.snapshot, accounts, messages: p.snapshot.messages.filter((m) => m.via !== a.id) },
        'Account connected',
        a.address,
        false,
      )
      db.db.exec('COMMIT')
    } catch (e) {
      db.db.exec('ROLLBACK')
      throw e
    }
  }
}

function client(token: string) {
  return async function api(url: string, method = 'GET', body?: unknown) {
    const endpoint = new URL(url)
    check(
      [google, 'https://gmail.googleapis.com', 'https://graph.microsoft.com'].includes(endpoint.origin),
      'Unexpected provider endpoint.',
    )
    const response = await fetch(url, {
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        ...(endpoint.origin.includes('graph.microsoft') ? { Prefer: 'outlook.timezone="UTC"' } : {}),
      },
      method,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    })
    if (method === 'DELETE' && (response.ok || response.status === 404 || response.status === 410))
      return {}
    if (method === 'POST' && response.status === 409)
      throw new Problem('Calendar item already exists.', 409)
    check(response.ok, 'Could not sync this account. Retry or reconnect.', 502)
    return response.json()
  }
}
type Api = ReturnType<typeof client>
const item = z.object({
  id: z.string().min(1),
  summary: z.string().nullish(),
  subject: z.string().nullish(),
  status: z.string().optional(),
  isCancelled: z.boolean().optional(),
  transparency: z.string().optional(),
  showAs: z.string().optional(),
  responseStatus: z.object({ response: z.string() }).optional(),
  attendees: z
    .array(z.object({ self: z.boolean().optional(), responseStatus: z.string().optional() }))
    .optional(),
  start: z.object({ dateTime: z.string().optional(), date: z.string().optional() }).optional(),
  end: z.object({ dateTime: z.string().optional(), date: z.string().optional() }).optional(),
  extendedProperties: z.object({ private: z.record(z.string(), z.string()).optional() }).optional(),
})
const page = z.object({
  items: z.array(item).optional(),
  value: z.array(item).optional(),
  nextPageToken: z.string().optional(),
  '@odata.nextLink': z.string().optional(),
})
const windowStart = () => today - 30
const windowEnd = () => today + 91
type Copy = { item: string; remote: string; fingerprint: string; day: number }
async function readCalendar(api: Api, a: Account, zone: string, copies: Copy[]) {
  const g = a.provider === 'calendar'
  const lo = instant(zone, windowStart(), 0),
    hi = instant(zone, windowEnd(), 0)
  const base = g
    ? googleEvents +
      '?' +
      new URLSearchParams({ timeMin: lo, timeMax: hi, singleEvents: 'true', maxResults: '2500' })
    : graph +
      '/calendarView?' +
      new URLSearchParams({
        startDateTime: lo,
        endDateTime: hi,
        $top: '500',
        $select: 'id,subject,start,end,isCancelled,showAs,responseStatus',
      })
  const skip = new Set(copies.map((c) => c.remote))
  const entries: Entry[] = []
  let url = base
  const datetime = (time?: { date?: string; dateTime?: string }) => {
    if (time?.date)
      return instant(zone, Math.round((Date.parse(time.date) - Date.parse(iso(0))) / 86400000), 0)
    check(time?.dateTime, 'Missing provider event time.')
    return time.dateTime + (!g && !/(Z|[+-]\d\d:\d\d)$/.test(time.dateTime) ? 'Z' : '')
  }
  for (let n = 0; url; n++) {
    check(n < 100, 'Too many calendar pages.')
    const data = page.parse(await api(url))
    const list = g ? data.items : data.value
    check(list, 'Unexpected calendar response.')
    for (const e of list) {
      if (
        skip.has(e.id) ||
        e.extendedProperties?.private?.daymark === a.id ||
        e.isCancelled ||
        e.status === 'cancelled' ||
        e.transparency === 'transparent' ||
        e.showAs === 'free' ||
        e.responseStatus?.response === 'declined' ||
        e.attendees?.some((p) => p.self && p.responseStatus === 'declined')
      )
        continue
      for (const time of split(datetime(e.start), datetime(e.end), zone)) {
        if (time.day < windowStart() || time.day >= windowEnd()) continue
        entries.push({
          ...time,
          id: 'remote_' + digest(a.id + '|' + e.id + '|' + time.day),
          title: (e.summary || e.subject || 'Busy').trim().slice(0, 200) || 'Busy',
          kind: 'meeting',
          account: a.id,
          guests: [],
          external: true,
          pinned: true,
          icon: a.provider,
        })
      }
    }
    url = g
      ? data.nextPageToken
        ? base + '&pageToken=' + encodeURIComponent(data.nextPageToken)
        : ''
      : data['@odata.nextLink'] || ''
  }
  return entries
}
async function inbox(api: Api, a: Account) {
  const result: Message[] = []
  function add(id: string, subject: string, sender: string, email: string, body: string) {
    result.push({
      id: digest(a.id + id),
      via: a.id,
      sender: sender || email,
      email,
      subject: subject || 'No subject',
      title: (subject || 'Follow-up').slice(0, 200),
      body: (body || '').slice(0, 350),
      day: today,
      start: 840,
      duration: 30,
    })
  }
  if (a.provider === 'calendar') {
    const list = await api(gmail + '?labelIds=STARRED&labelIds=INBOX&maxResults=10')
    for (const { id } of list.messages || []) {
      const m = await api(
        gmail +
          '/' +
          encodeURIComponent(id) +
          '?format=metadata&metadataHeaders=From&metadataHeaders=Subject',
      )
      const header = (name: string) =>
        m.payload.headers.find((h: { name: string }) => h.name.toLowerCase() === name)?.value || ''
      const from = header('from')
      add(
        id,
        header('subject'),
        from.split('<')[0].replaceAll('"', '').trim(),
        from.match(/<(.+?)>/)?.[1] || from,
        m.snippet,
      )
    }
  } else {
    const list = await api(
      graph +
        '/mailFolders/inbox/messages?' +
        new URLSearchParams({
          $filter: "flag/flagStatus eq 'flagged'",
          $top: '10',
          $select: 'id,from,subject,bodyPreview',
        }),
    )
    for (const m of list.value)
      if (m.from?.emailAddress)
        add(m.id, m.subject, m.from.emailAddress.name, m.from.emailAddress.address, m.bodyPreview)
  }
  return result
}

// Only reconcile copies whose remote IDs we created. Never patch imported meetings.
async function reconcile(db: Store, api: Api, s: Snapshot, a: Account, copies: Copy[]) {
  const g = a.provider === 'calendar',
    base = g ? googleEvents : graph + '/events'
  const wanted = new Map<string, { title: string; start: string; end: string; day: number }>()
  for (const e of s.events) {
    const own = e.account === a.id && !e.external
    if (!own && !s.accounts.some((b) => b.id === e.account && b.mirrorTo.includes(a.id))) continue
    if (e.day < windowStart() || e.day >= windowEnd()) continue
    wanted.set(e.id, { day: e.day, title: own ? e.title : 'Busy', ...interval(e, s.zone) })
  }
  const existing = new Map(copies.map((c) => [c.item, c]))
  for (const [key, value] of wanted) {
    const prior = existing.get(key),
      fingerprint = digest(JSON.stringify(value))
    if (prior?.fingerprint === fingerprint) continue
    // Keep an idempotency key across interrupted requests. Re-enabling a mirror
    // after deletion must get a fresh ID because providers retain tombstones.
    let operation = ''
    if (!prior) {
      db.db.prepare('INSERT OR IGNORE INTO pending_create VALUES(?,?,?)').run(a.id, key, uid())
      operation = String(
        db.db.prepare('SELECT operation FROM pending_create WHERE account=? AND item=?').get(a.id, key)!
          .operation,
      )
    }
    const path =
      base + (prior ? '/' + encodeURIComponent(prior.remote) : '') + (g ? '?sendUpdates=none' : '')
    const { start, end, title } = value
    const data = g
      ? {
          ...(!prior ? { id: digest(operation) } : {}),
          summary: title,
          visibility: 'private',
          transparency: 'opaque',
          start: { dateTime: start },
          end: { dateTime: end },
          extendedProperties: { private: { daymark: a.id } },
          reminders: { useDefault: false },
        }
      : {
          ...(!prior ? { transactionId: operation } : {}),
          subject: title,
          sensitivity: 'private',
          showAs: 'busy',
          isReminderOn: false,
          start: { dateTime: start.replace('Z', ''), timeZone: 'UTC' },
          end: { dateTime: end.replace('Z', ''), timeZone: 'UTC' },
        }
    const remote = await api(path, prior ? 'PATCH' : 'POST', data).catch(async (error) => {
      if (!g || prior || !(error instanceof Problem) || error.status !== 409) throw error
      const found = await api(base + '/' + digest(operation))
      check(found.extendedProperties?.private?.daymark === a.id, 'Cannot verify existing copy.')
      return found
    })
    db.db
      .prepare('INSERT OR REPLACE INTO copies VALUES(?,?,?,?,?)')
      .run(a.id, key, z.string().min(1).parse(remote.id), fingerprint, value.day)
    db.db.prepare('DELETE FROM pending_create WHERE account=? AND item=?').run(a.id, key)
  }
  for (const copy of copies) {
    if (wanted.has(copy.item)) continue
    // Leave historical records in place when the rolling window advances.
    if (copy.day < windowStart()) {
      db.db.prepare('DELETE FROM copies WHERE account=? AND item=?').run(a.id, copy.item)
      continue
    }
    await api(base + '/' + encodeURIComponent(copy.remote) + (g ? '?sendUpdates=none' : ''), 'DELETE')
    db.db.prepare('DELETE FROM copies WHERE account=? AND item=?').run(a.id, copy.item)
  }
}
export async function sync(db: Store) {
  const p = db.read()
  const s = structuredClone(p.snapshot)
  const sources = s.accounts.filter((a) => a.provider !== 'local')
  if (!sources.length) return p
  const targets = new Map<Account, { api: Api; copies: Copy[] }>()
  for (const a of sources) {
    try {
      const token = db.token(a.id)
      const tokens = await exchange(token.provider as Provider, {
        grant_type: 'refresh_token',
        refresh_token: token.refresh,
      })
      if (tokens.refresh_token) db.setToken(a.id, { ...token, refresh: tokens.refresh_token })
      const api = client(tokens.access_token)
      const copies = db.db
        .prepare('SELECT item,remote,fingerprint,day FROM copies WHERE account=?')
        .all(a.id) as Copy[]
      const entries = await readCalendar(api, a, s.zone, copies)
      check(
        entries.length + s.events.filter((e) => e.account !== a.id || !e.external).length <= 30000,
        'Calendar is too large.',
      )
      s.events = s.events.filter((e) => e.account !== a.id || !e.external).concat(entries)
      s.messages = s.messages.filter((m) => m.via !== a.id)
      a.online = true
      a.issue = undefined
      a.synced = new Date().toISOString()
      if (a.inbox && a.mailGranted) {
        try {
          s.messages.push(...(await inbox(api, a)))
        } catch {
          a.issue = 'Mail sync failed. Check mail permissions.'
        }
      }
      if (a.write) targets.set(a, { api, copies })
    } catch (e) {
      a.online = false
      a.issue = e instanceof Problem ? e.message : 'Sync failed. Retry or reconnect.'
    }
  }
  if (sources.every((a) => a.online)) {
    for (const [a, { api, copies }] of targets) {
      try {
        await reconcile(db, api, s, a, copies)
      } catch {
        a.online = false
        a.issue = 'Could not publish calendar changes. Retry or check write access.'
      }
    }
  }
  // Keep the relative order of unchanged entries for stable plan comparisons.
  const positions = new Map(p.snapshot.events.map((e, i) => [e.id, i]))
  s.events.sort((l, r) => (positions.get(l.id) ?? Infinity) - (positions.get(r.id) ?? Infinity))
  return db.refreshed(p, s)
}
