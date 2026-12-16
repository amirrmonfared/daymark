import { defaultHours, type Entry, type Snapshot, type LinkSpec, Limits } from './schema.ts'
import { mainAccount, revision, type Plan, type Change } from './schedule.ts'
import { localTime, type CalendarTime, range, monday, clock } from './dates.ts'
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
export function blocks(s: Snapshot, e: Entry, owner: string) {
  const a = mainAccount(s, e.account)
  return a.checks || a.id === owner || a.mirrorTo.some((id) => id === owner || mainAccount(s, id).checks)
}
type WindowRequest = {
  day: number
  owner: string
  from?: number
  until?: number
  buffer?: number
  skip?: string
  notice?: number
  at?: CalendarTime
}
export type Opening = { day: number; start: number; end: number }
export function openings(s: Snapshot, request: WindowRequest): Opening[] {
  const { day, owner, skip, notice = 15, at = localTime(s.zone) } = request
  if (unavailable(s, owner) || day < at.today) return []
  const hours = s.hours ?? defaultHours
  const buffer = Math.max(hours.buffer, request.buffer ?? 0)
  const from = Math.max(hours.start, request.from ?? 0)
  const until = Math.min(hours.end, request.until ?? 1440)
  let cursor = Math.max(from, day === at.today ? at.now + notice : 0)
  const entries = s.events
    .filter((e) => e.id !== skip && e.day === day && blocks(s, e, owner))
    .sort((a, b) => a.start - b.start)
  const gaps: Opening[] = []
  function include(end: number) {
    const start = from + Math.ceil((cursor - from) / 15) * 15
    if (end - start >= 15) gaps.push({ day, start, end })
  }
  for (const e of entries) {
    if (e.start - buffer >= until) break
    include(e.start - buffer)
    cursor = Math.max(cursor, e.start + e.duration + buffer)
  }
  include(until)
  return gaps
}
export function times(s: Snapshot, request: WindowRequest & { length: number }) {
  const slots: number[] = []
  for (const gap of openings(s, request))
    for (let t = gap.start; t + request.length <= gap.end; t += 15) slots.push(t)
  return slots
}
export function checkedCalendars(s: Snapshot, owner: string) {
  return s.accounts.filter(
    (a) =>
      a.checks || a.id === owner || a.mirrorTo.some((id) => id === owner || mainAccount(s, id).checks),
  )
}
export function rejection(
  s: Snapshot,
  l: LinkSpec,
  d: number,
  t: number,
  { today, now } = localTime(s.zone),
): string | undefined {
  if (!l.active) return 'The link is paused.'
  if (l.once && s.events.some((e) => e.link === l.id))
    return 'The single-use link has already been booked.'
  const down = unavailable(s, l.account)
  if (down) return down.name + ' is offline. Reconnect before offering times.'
  if (d < today || d >= today + Limits.bookingDays || d - monday(d) >= 5)
    return 'Outside the two-week weekday window.'
  if (d === today && t < now + Limits.noticeMinutes) return 'Less than one hour of notice.'
  if (t < l.from || t + l.length > l.until || t % 30 !== 0)
    return 'Outside the link’s window or half-hour start times.'
  const slot = { day: d, start: t, duration: l.length }
  const conflicts = s.events
    .filter((e) => overlap(e, slot, l.buffer) && blocks(s, e, l.account))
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
export function bookable(s: Snapshot, link: LinkSpec, d: number, at = localTime(s.zone)) {
  const slots: number[] = []
  // Only an earlier booking of this single-use link can block a different day.
  const events = s.events.filter((e) => e.day === d || (link.once && e.link === link.id))
  const calendar = { ...s, events }
  for (let t = Math.ceil(link.from / 30) * 30; t + link.length <= link.until; t += 30) {
    if (!rejection(calendar, link, d, t, at)) slots.push(t)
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
    const owner = after ? after.account : before.account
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

export function planError(s: Snapshot, plan: Plan, changes: Change[], at = localTime(s.zone)) {
  const error = validate(s, changes, plan.revision)
  if (error) return error
  if (
    (plan.slot || plan.weekly || plan.request) &&
    changes.some(
      ({ after }) => after && (after.day < at.today || (after.day === at.today && after.start < at.now)),
    )
  )
    return 'This time has passed. Choose a new time.'
  return ''
}
