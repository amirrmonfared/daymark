import { type Entry, type Snapshot, EventKind, defaultHours } from './schema.ts'
import { localTime, type CalendarTime, clock, lengthText, dayName } from './dates.ts'
import { openings, unavailable, checkedCalendars, type Opening } from './availability.ts'
import { focusTotal } from './schedule.ts'

export const lengthOf = (slot: Opening) => slot.end - slot.start
export function occupied(entries: Entry[]) {
  const endByDay = new Map<number, number>()
  let minutes = 0
  for (const e of [...entries].sort((a, b) => a.start - b.start)) {
    const end = endByDay.get(e.day) ?? 0
    const stop = e.start + e.duration
    minutes += Math.max(0, stop - Math.max(e.start, end))
    endByDay.set(e.day, Math.max(end, stop))
  }
  return minutes
}
export function briefing(
  s: Snapshot,
  days: number[],
  at: CalendarTime = localTime(s.zone),
  owner = 'work',
) {
  const hours = s.hours ?? defaultHours
  const entries = s.events
    .filter((e) => days.includes(e.day))
    .sort((a, b) => a.day - b.day || a.start - b.start)
  const meetings = entries.filter((e) => e.kind === EventKind.Meeting)
  const workdays = days.length === 7 ? days.slice(0, 5) : days
  const windows = workdays.flatMap((day) => openings(s, { day, owner, at }))
  const best = windows.reduce<Opening | undefined>(
    (top, item) => (!top || lengthOf(item) > lengthOf(top) ? item : top),
    undefined,
  )
  const covered = occupied(meetings)
  const overlaps = meetings.reduce((n, m) => n + m.duration, 0) - covered
  return {
    entries,
    meetings,
    covered,
    overlaps,
    hours,
    best,
    windows,
    focus: focusTotal(s, days),
    free: windows.reduce((n, w) => n + lengthOf(w), 0),
    count: checkedCalendars(s, owner).length,
    offline: unavailable(s, owner),
  }
}
export function explainBrief(s: Snapshot, days: number[], at: CalendarTime, owner?: string) {
  const calendar = owner ? { ...s, events: s.events.filter((e) => e.account === owner) } : s
  const b = briefing(s, days, at, owner)
  const selected = owner ? briefing(calendar, days, at, owner) : b
  const summary = [
    lengthText(selected.covered) + ' in meetings and ' + lengthText(selected.focus) + ' of focus time.',
  ]
  if (selected.overlaps) summary.push('Meetings overlap by ' + lengthText(selected.overlaps) + '.')
  if (days.length === 7 && !owner) {
    const gap = s.goal - b.focus
    summary.push(
      gap > 0
        ? lengthText(gap) + ' left to reach your ' + lengthText(s.goal) + ' goal.'
        : 'Weekly focus goal met.',
    )
  }
  if (b.offline) summary.push('Availability is uncertain while ' + b.offline.name + ' is offline.')
  else if (b.best)
    summary.push(
      lengthText(b.free) +
        ' available. Longest opening is ' +
        dayName(b.best.day) +
        ' from ' +
        clock(b.best.start) +
        ' to ' +
        clock(b.best.end) +
        '.',
    )
  else summary.push('No open time left in your planning hours.')
  return summary.join(' ')
}
