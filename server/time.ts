import { Temporal } from '@js-temporal/polyfill'
import { dayOffset, iso, type Entry } from '../shared/calendar/index.ts'

// Reject ambiguous and nonexistent local appointments instead of silently shifting them.
export function instant(zone: string, day: number, minute: number) {
  const civil = Temporal.PlainDate.from(iso(day)).toPlainDateTime().add({ minutes: minute })
  return civil.toZonedDateTime(zone, { disambiguation: 'reject' }).toInstant().toString()
}
export function interval(e: Pick<Entry, 'day' | 'start' | 'duration'>, zone: string) {
  return { start: instant(zone, e.day, e.start), end: instant(zone, e.day, e.start + e.duration) }
}
export function split(start: string, end: string, zone: string) {
  if (Temporal.Instant.compare(start, end) >= 0) return []
  const local = (v: string) => {
    const t = Temporal.Instant.from(v).toZonedDateTimeISO(zone)
    return {
      day: dayOffset(new Date(t.toPlainDate().toString() + 'T00:00:00Z')),
      t: t.hour * 60 + t.minute,
      seconds: t.second,
    }
  }
  const a = local(start),
    b = local(end)
  const entries = []
  if (b.day - a.day > 3660) throw new RangeError('Event too long')
  for (let day = a.day; day <= b.day; day++) {
    const from = day === a.day ? a.t : 0
    const to = day === b.day ? b.t + Number(!!b.seconds) : 1440
    if (to > from) entries.push({ day, start: from, duration: to - from })
    else if (day === a.day && a.day === b.day) entries.push({ day, start: 0, duration: 1440 })
  }
  return entries
}
