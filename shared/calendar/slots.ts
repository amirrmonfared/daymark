import { type Entry, type Snapshot, EventKind, Preference, defaultHours } from './schema.ts'
import { uid, revision, mainAccount, type SlotSpec, type Plan, type Choice } from './schedule.ts'
import { localTime, type CalendarTime, dayName, lengthText, clock } from './dates.ts'
import { openings, overlap, unavailable, type Opening } from './availability.ts'
import { lengthOf } from './brief.ts'

type Request = Pick<SlotSpec, 'days' | 'length'> &
  Partial<Omit<SlotSpec, 'days' | 'length'>> & { at?: CalendarTime }
type Candidate = { event: Entry; gap: Opening; preferred: boolean }
export function preferredTime(s: Snapshot, start: number, length: number) {
  const preference = s.hours?.preferred
  return preference === Preference.Morning
    ? start + length <= 720
    : preference === Preference.Afternoon && start >= 780
}
function optionsFor(s: Snapshot, spec: SlotSpec, source: Entry, at: CalendarTime) {
  const { length, days, from, until, exact, account, entry, kind } = spec
  const preference = kind === EventKind.Focus ? s.hours?.preferred : undefined
  const candidates: Candidate[] = []
  let largest = 0
  for (const day of days) {
    if (exact !== undefined && exact < (from ?? 0)) continue
    const gaps = openings(s, {
      day,
      owner: account,
      from: exact ?? from,
      until: exact === undefined ? until : Math.min(exact + length, until ?? 1440),
      skip: entry?.id,
      at,
    })
    for (const gap of gaps) {
      largest = Math.max(largest, lengthOf(gap))
      for (let start = gap.start; start + length <= gap.end; start += 15) {
        if (start === entry?.start && day === entry.day && length === entry.duration) continue
        const preferred = kind === EventKind.Focus && preferredTime(s, start, length)
        candidates.push({ event: { ...source, day, start, duration: length }, preferred, gap })
      }
    }
  }
  candidates.sort(
    (a, b) =>
      Number(b.preferred) - Number(a.preferred) ||
      a.event.day - b.event.day ||
      a.event.start - b.event.start,
  )
  const options: Choice[] = []
  for (const { event, gap, preferred } of candidates) {
    if (options.some((o) => o.changes.some((c) => c.after && overlap(c.after, event)))) continue
    const reason = preferred
      ? 'Matches your preferred ' + preference + '. '
      : spec.exact !== undefined
        ? 'Matches the requested start. '
        : ''
    options.push({
      label:
        dayName(event.day, { weekday: 'short' }) +
        ' · ' +
        clock(event.start) +
        ' – ' +
        clock(event.start + length),
      why:
        reason +
        'Fits the ' +
        clock(gap.start) +
        '–' +
        clock(gap.end) +
        ' opening. Other events stay in place.',
      changes: [{ before: entry, after: event }],
    })
    if (options.length === 3) break
  }
  return { options, largest }
}

function noFit(s: Snapshot, spec: SlotSpec, largest: number) {
  const { start, end, buffer } = s.hours ?? defaultHours
  const { length, exact, from, until, account } = spec
  const offline = unavailable(s, account)
  if (offline) return 'Reconnect ' + offline.name + ' before choosing a time.'
  const left = Math.max(start, exact ?? from ?? 0)
  const right = Math.min(end, until ?? 1440, exact !== undefined ? exact + length : 1440)
  if (right - left < length)
    return (
      'A ' +
      lengthText(length) +
      ' block won’t fit the requested window inside ' +
      clock(start) +
      '–' +
      clock(end) +
      '. Try a shorter duration or a different window.'
    )
  if (exact !== undefined)
    return 'The ' + clock(exact) + ' start is unavailable. Try “later” to look for the next opening.'
  return (
    (largest ? 'The longest opening is ' + lengthText(largest) + '. ' : 'No opening fits. ') +
    (buffer ? 'Your ' + buffer + ' min buffer is included. ' : '') +
    'Try a different day or duration.'
  )
}
export function slotPlan(s: Snapshot, request: Request): Plan {
  const { days, length, entry, from, until, exact, at = localTime(s.zone) } = request
  const account = entry?.account ?? request.account ?? 'work'
  const title = entry?.title ?? request.title ?? 'Focus time'
  const kind = entry?.kind ?? request.kind ?? EventKind.Focus
  const slot: SlotSpec = { days, length, entry, from, until, exact, account, title, kind }
  const source: Entry = entry ?? {
    id: uid(),
    title,
    day: days[0],
    start: 0,
    duration: length,
    account,
    kind,
    guests: [],
  }
  const { options, largest } = optionsFor(s, slot, source, at)
  return {
    title: entry
      ? 'Move ' + title
      : kind === EventKind.Meeting
        ? 'Schedule ' + title
        : 'Protect ' + lengthText(length),
    options,
    slot,
    revision: revision(s),
    reason: options.length ? undefined : noFit(s, slot, largest),
  }
}
export function slotSummary(s: Snapshot, slot: SlotSpec) {
  const hours = s.hours ?? defaultHours
  const day =
    slot.days.length === 1
      ? dayName(slot.days[0])
      : dayName(slot.days[0]) + ' – ' + dayName(slot.days[slot.days.length - 1])
  const window =
    slot.exact === undefined
      ? clock(Math.max(hours.start, slot.from ?? 0)) +
        '–' +
        clock(Math.min(hours.end, slot.until ?? 1440))
      : clock(slot.exact)
  return day + ' · ' + window + ' · ' + mainAccount(s, slot.account).name
}
