import { type Entry, type Snapshot, type LinkSpec, Limits } from './schema.ts'
import { mainAccount, revision, type Change } from './schedule.ts'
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
type SlotRequest = {
  day: number
  owner: string
  length: number
  from?: number
  until?: number
  buffer?: number
  skip?: string
  notice?: number
  at?: CalendarTime
}
export function times(
  s: Snapshot,
  {
    day,
    owner,
    length,
    from = 540,
    until = 1080,
    buffer = 0,
    skip,
    notice = 15,
    at = localTime(s.zone),
  }: SlotRequest,
) {
  const { today, now } = at
  const slots: number[] = []
  if (unavailable(s, owner) || day < today) return slots
  const entries = s.events.filter((e) => e.id !== skip && e.day === day && blocks(s, e, owner))
  for (let t = from; t + length <= until; t += 15) {
    if (day === today && t < now + notice) continue
    if (!entries.some((e) => overlap(e, { day, start: t, duration: length }, buffer))) slots.push(t)
  }
  return slots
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
  for (let t = Math.ceil(link.from / 30) * 30; t + link.length <= link.until; t += 30) {
    if (!rejection(s, link, d, t, at)) slots.push(t)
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
