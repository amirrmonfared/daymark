export type Brand =
  | 'local'
  | 'calendar'
  | 'gmail'
  | 'meet'
  | 'outlook'
  | 'teams'
  | 'zoom'
  | 'figma'
  | 'linear'
  | 'notion'
  | 'slack'
export type Account = {
  id: string
  name: string
  address: string
  provider: 'local' | 'calendar' | 'outlook'
  write?: boolean
  mailGranted?: boolean
  synced?: string
  issue?: string
  tone: 'blue' | 'mint' | 'peach' | 'rose' | 'sand'
  show: boolean
  checks: boolean
  online: boolean
  mirrorTo: string[]
  inbox: boolean
}
export type Entry = {
  id: string
  title: string
  day: number
  start: number
  duration: number
  account: string
  kind: 'meeting' | 'focus' | 'personal' | 'task'
  guests: string[]
  external?: boolean
  icon?: Brand
  place?: string
  note?: string
  pinned?: boolean
  link?: string
}
export type LinkSpec = {
  id: string
  name: string
  account: string
  length: number
  buffer: number
  from: number
  until: number
  once: boolean
  active: boolean
}
export type Snapshot = {
  events: Entry[]
  accounts: Account[]
  links: LinkSpec[]
  goal: number
  block: number
  focusVisible: boolean
  archive: string[]
  messages: Message[]
  owner: string
  zone: string
}
export type Receipt = { label: string; detail: string; at: string }
export type Data = Snapshot & {
  history: Receipt[]
  version: number
  canUndo: boolean
  capabilities: { google: boolean; microsoft: boolean; ai: string; guest: string; localOnly: boolean }
}
export type Change = { before?: Entry; after?: Entry }
export type Choice = { label: string; why: string; changes: Change[] }
export type Plan = {
  title: string
  options: Choice[]
  request?: string
  fromPrompt?: string
  revision: string
}
export type Message = {
  id: string
  sender: string
  email: string
  via: string
  subject: string
  body: string
  day: number
  start: number
  duration: number
  title: string
}

// A day is the civil date index relative to a Monday, independent of DST.
export let zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
export let today: number
export let now: number
export const date = (d: number) => new Date(Date.UTC(1970, 0, 5 + d))
export function tick(tz = zone, instant = new Date()) {
  zone = tz
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instant)
      .map((x) => [x.type, x.value]),
  )
  today = dayOffset(new Date(Date.UTC(+p.year, +p.month - 1, +p.day)))
  now = +p.hour * 60 + +p.minute
}
export const dayOffset = (dt: Date) => Math.round((dt.valueOf() - date(0).valueOf()) / 86400000)
tick()
export const iso = (d: number) => date(d).toISOString().slice(0, 10)
export const dayName = (
  day: number,
  options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' },
) => date(day).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' })
export const monday = (day: number) => 7 * Math.floor(day / 7)
export const week = (d: number, length = 5) => Array.from({ length }, (_, i) => monday(d) + i)
export const pad = (n: number) => String(n).padStart(2, '0')
export const clock = (m: number) => pad(Math.floor(m / 60)) + ':' + pad(m % 60)
export const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
export const range = (e: Pick<Entry, 'start' | 'duration'>) =>
  clock(e.start) + ' – ' + clock(e.start + e.duration)
export const when = (e: Entry) => dayName(e.day) + ' · ' + range(e)
export const lengthText = (m: number) =>
  [m >= 60 ? Math.floor(m / 60) + 'h' : '', m % 60 || !m ? (m % 60) + 'm' : ''].filter(Boolean).join(' ')
export const uid = () => crypto.randomUUID()
export const mainAccount = (s: Snapshot, id: string) => s.accounts.find((a) => a.id === id)!
export const visible = (s: Snapshot, e: Entry) =>
  mainAccount(s, e.account).show && (e.kind !== 'focus' || s.focusVisible)
export const focusTotal = (s: Snapshot, days: number[]) =>
  s.events.reduce((sum, e) => sum + (e.kind === 'focus' && days.includes(e.day) ? e.duration : 0), 0)
export const ended = (e: Entry) => e.day < today || (e.day === today && e.start + e.duration <= now)
export const alerts = (s: Snapshot) =>
  s.messages.filter((m) => mainAccount(s, m.via).inbox && !s.archive.includes(m.id))
export const revision = (s: Snapshot) =>
  JSON.stringify([
    s.events,
    s.accounts.map(({ show, synced, ...a }) => a),
    s.archive,
    s.links,
    s.goal,
    s.block,
  ])
export function initial(owner = 'My calendar', tz = zone): Snapshot {
  return {
    owner,
    zone: tz,
    accounts: [
      {
        id: 'work',
        name: 'Work',
        address: 'Local calendar',
        provider: 'local',
        tone: 'blue',
        show: true,
        checks: true,
        online: true,
        mirrorTo: [],
        inbox: false,
      },
      {
        id: 'home',
        name: 'Personal',
        address: 'Local calendar',
        provider: 'local',
        tone: 'peach',
        show: true,
        checks: true,
        online: true,
        mirrorTo: ['work'],
        inbox: false,
      },
    ],
    focusVisible: true,
    goal: 600,
    block: 90,
    events: [],
    links: [],
    archive: [],
    messages: [],
  }
}

export function project(s: Snapshot, destination: string) {
  const sources = s.accounts.filter((a) => a.mirrorTo.includes(destination))
  return s.events
    .filter((e) => sources.some((a) => a.id === e.account))
    .map((e) => ({
      day: e.day,
      start: e.start,
      duration: e.duration,
      title: 'Busy',
    }))
}
export function unavailable(s: Snapshot, owner?: string) {
  return s.accounts.find(
    (a) =>
      !a.online &&
      (a.checks || a.id === owner || a.mirrorTo.some((id) => id === owner || mainAccount(s, id).checks)),
  )
}
export function overlap(
  a: Pick<Entry, 'day' | 'start' | 'duration'>,
  b: Pick<Entry, 'day' | 'start' | 'duration'>,
  buffer = 0,
) {
  return (
    a.day === b.day && a.start < b.start + b.duration + buffer && b.start < a.start + a.duration + buffer
  )
}
function blocks(s: Snapshot, e: Entry, owner: string) {
  const a = mainAccount(s, e.account)
  return a.checks || a.id === owner || a.mirrorTo.some((id) => id === owner || mainAccount(s, id).checks)
}
export function times(
  s: Snapshot,
  day: number,
  owner: string,
  length: number,
  from = 540,
  until = 1080,
  buffer = 0,
  skip?: string,
  notice = 15,
) {
  const slots: number[] = []
  if (unavailable(s, owner) || day < today) return slots
  const entries = s.events.filter((e) => e.id !== skip && e.day === day && blocks(s, e, owner))
  for (let t = from; t + length <= until; t += 15) {
    if (day === today && t < now + notice) continue
    if (!entries.some((e) => overlap(e, { day, start: t, duration: length }, buffer))) slots.push(t)
  }
  return slots
}
export function rejection(s: Snapshot, l: LinkSpec, d: number, t: number): string | undefined {
  if (!l.active) return 'The link is paused.'
  if (l.once && s.events.some((e) => e.link === l.id))
    return 'The single-use link has already been booked.'
  const down = unavailable(s, l.account)
  if (down) return down.name + ' is offline. Reconnect before offering times.'
  if (d < today || d > today + 13 || d - monday(d) >= 5) return 'Outside the two-week weekday window.'
  if (d === today && t < now + 60) return 'Less than one hour of notice.'
  if (t < l.from || t + l.length > l.until || t % 30 !== 0)
    return 'Outside the link’s window or half-hour start times.'
  const slot = { day: d, start: t, duration: l.length }
  const conflicts = s.events
    .filter((e) => blocks(s, e, l.account) && overlap(e, slot, l.buffer))
    .sort((a, b) => Number(overlap(b, slot)) - Number(overlap(a, slot)))
  const e = conflicts[0]
  if (!e) return undefined
  const account = mainAccount(s, e.account)
  const direct = account.id === l.account || account.checks
  return (
    (overlap(e, slot) ? 'Busy' : 'Buffer of ' + l.buffer + ' min') +
    ' · ' +
    (direct ? account.name + ' · ' + e.title : 'Mirrored Busy time') +
    ' · ' +
    range(e)
  )
}
export function bookable(s: Snapshot, link: LinkSpec, d: number) {
  const slots: number[] = []
  for (let t = Math.ceil(link.from / 30) * 30; t + link.length <= link.until; t += 30) {
    if (!rejection(s, link, d, t)) slots.push(t)
  }
  return slots
}
export function updated(events: Entry[], changes: Change[]) {
  return [
    ...events.filter((e) => !changes.some((c) => c.before?.id === e.id)),
    ...changes.flatMap((c) => (c.after ? [c.after] : [])),
  ]
}
export function validate(s: Snapshot, changes: Change[], rev: string) {
  if (revision(s) !== rev) return 'The schedule or rules changed. Please make a fresh plan.'
  const all = updated(s.events, changes)
  for (const { before, after } of changes) {
    if (before && !s.events.some((e) => e.id === before.id))
      return 'The original event changed. Please refresh.'
    const owner = after?.account || before!.account
    const down = unavailable(s, owner)
    if (down) return down.name + ' is offline. Reconnect in Calendars & sync.'
    if (before?.external) return 'Edit this event on its original calendar.'
    if (!after) continue
    if (
      !after.title.trim() ||
      after.duration < 15 ||
      after.start < 0 ||
      after.start + after.duration > 1440
    )
      return 'Choose a title and at least 15 minutes within one day.'
    const conflict = all.find((e) => e.id !== after.id && overlap(e, after) && blocks(s, e, owner))
    if (conflict)
      return (
        'This overlaps ' +
        mainAccount(s, conflict.account).name +
        ' at ' +
        clock(conflict.start) +
        '. Choose a different time.'
      )
  }
  return ''
}

export function messagePlan(s: Snapshot, m: Message): Plan {
  const options: Choice[] = []
  const startDay = Math.max(today, m.day)
  const call: Entry = {
    id: uid(),
    title: m.title,
    day: startDay,
    start: m.start,
    duration: m.duration,
    account: m.via,
    kind: 'meeting',
    guests: [m.email],
  }
  const conflict = s.events.filter((e) => overlap(e, call, 15) && blocks(s, e, m.via))
  const flex = conflict[0]
  if (
    conflict.length === 1 &&
    flex.kind === 'focus' &&
    !flex.pinned &&
    !flex.external &&
    !ended(flex) &&
    !flex.guests.length &&
    times(s, startDay, m.via, m.duration, m.start, m.start + m.duration, 15, flex.id).includes(m.start)
  ) {
    const gap = times(s, startDay, flex.account, flex.duration, 540, m.start - 15, 0, flex.id).at(-1)
    if (gap !== undefined)
      options.push({
        label: 'Keep ' + clock(call.start) + ' · move focus',
        why:
          'Keep all ' +
          lengthText(flex.duration) +
          ' of focus before the meeting. Other events stay in place.',
        changes: [{ before: flex, after: { ...flex, start: gap } }, { after: call }],
      })
  }
  for (let d = startDay; d < startDay + 7 && options.length < 3; d++) {
    if (d !== startDay && d - monday(d) > 4) continue
    const openings = times(s, d, m.via, m.duration, 540, 1080, 15)
    const t = openings.sort((a, b) => Math.abs(a - m.start) - Math.abs(b - m.start))[0]
    if (t === undefined) continue
    options.push({
      label: dayName(d) + ' · ' + clock(t),
      why: 'A free time on your calendars with a 15-minute buffer. Confirm with the sender separately.',
      changes: [{ after: { ...call, day: d, start: t } }],
    })
  }
  return { title: m.subject, request: m.id, options, revision: revision(s) }
}

export function summary(s: Snapshot, m: Message) {
  const first = messagePlan(s, m).options[0]
  const call = first?.changes.at(-1)?.after
  return {
    title: m.subject,
    body: call
      ? m.sender +
        ' · ' +
        when(call) +
        (first.changes.length > 1 ? ' with a focus block moved.' : ' is open on your side.')
      : 'No matching time. Check your availability.',
  }
}

export function slotPlan(
  s: Snapshot,
  days: number[],
  length: number,
  entry?: Entry,
  from = 540,
  until = 1080,
  title = 'Focus time',
): Plan {
  const source: Entry = entry || {
    id: uid(),
    title,
    day: days[0],
    start: 540,
    duration: length,
    account: 'work',
    kind: 'focus',
    guests: [],
  }
  const options: Choice[] = []
  const candidates = days.flatMap((day) =>
    times(s, day, source.account, length, from, until, 0, entry?.id)
      .filter((t) => day !== entry?.day || t !== entry.start)
      .map((start) => ({ ...source, day, start, duration: length })),
  )
  for (const candidate of candidates) {
    if (options.some((o) => overlap(o.changes[0].after!, candidate))) continue
    options.push({
      label: dayName(candidate.day, { weekday: 'long' }) + ' · ' + clock(candidate.start),
      why: 'Fits ' + lengthText(length) + ' inside working hours. No other events need to move.',
      changes: [{ before: entry, after: candidate }],
    })
    if (options.length === 3) break
  }
  return {
    title: entry ? 'Move ' + entry.title : 'Protect ' + lengthText(length),
    options,
    revision: revision(s),
  }
}
export function focusPlan(s: Snapshot, day: number): Plan {
  const remaining = Math.max(0, s.goal - focusTotal(s, week(day, 7)))
  const changes: Change[] = []
  let left = remaining
  for (const d of week(day)) {
    if (!left) break
    const size = Math.max(30, Math.min(s.block, left))
    const result = slotPlan(s, [d], size)
    if (result.options.length) {
      changes.push(result.options[0].changes[0])
      left = Math.max(0, left - size)
    }
  }
  const label = lengthText(changes.reduce((n, c) => n + c.after!.duration, 0))
  return {
    title: 'Plan focus time',
    revision: revision(s),
    options: changes.length
      ? [
          {
            label: 'Add ' + label,
            why:
              'At most one new block per workday. ' +
              (left
                ? lengthText(left) + ' would still be unscheduled.'
                : 'Your weekly target would be met.'),
            changes,
          },
        ]
      : [],
  }
}

export function preparation(s: Snapshot, target: Entry, length = 30): Plan {
  const candidates: Choice[] = []
  for (let day = target.day; day >= Math.max(today, target.day - 4); day--) {
    if (day - monday(day) > 4) continue
    const free = times(
      s,
      day,
      target.account,
      length,
      540,
      day === target.day ? Math.min(1080, target.start) : 1080,
    )
    if (!free.length) continue
    const start = free.at(-1)!
    const after: Entry = {
      id: uid(),
      title: target.title.replace(/ meeting$/i, '') + ' prep',
      account: target.account,
      kind: 'focus',
      day,
      start,
      duration: length,
      guests: [],
      note: 'Prepare for ' + target.title + ' · ' + when(target),
    }
    candidates.push({
      label: dayName(day) + ' · ' + clock(start),
      why:
        'The latest uninterrupted ' +
        lengthText(length) +
        ' on ' +
        dayName(day, { weekday: 'long' }) +
        ' before ' +
        target.title +
        '. The meeting and its guests stay unchanged.',
      changes: [{ after }],
    })
    if (candidates.length === 3) break
  }
  return { title: 'Prep for ' + target.title, options: candidates, revision: revision(s) }
}

export function offerTimes(s: Snapshot, link: LinkSpec, days: number[]) {
  const available = days
    .map((day) => ({ day, slots: bookable(s, link, day) }))
    .filter((d) => d.slots.length)
  const offers: { day: number; start: number }[] = []
  while (offers.length < 3) {
    const len = offers.length
    for (const { day, slots } of available) {
      const start = slots.find(
        (t) => !offers.some((o) => o.day === day && Math.abs(o.start - t) < link.length + link.buffer),
      )
      if (start !== undefined) offers.push({ day, start })
      if (offers.length === 3) break
    }
    if (len === offers.length) break
  }
  return offers
}
