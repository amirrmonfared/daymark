import ICAL from 'ical.js'
import { createHash } from 'node:crypto'
import {
  type Entry,
  EventKind,
  Provider,
  type Snapshot,
  project,
  dayOffset,
  iso,
  localTime,
  Limits,
} from '../shared/calendar/index.ts'
import { instant, interval, split } from './time.ts'
import { check, Problem } from './problem.ts'

export function parseCalendar(
  value: string,
  account: string,
  s: Pick<Snapshot, 'accounts' | 'zone'>,
  at = localTime(s.zone),
) {
  const { today } = at
  check(
    s.accounts.some((a) => a.id === account && a.provider === Provider.Local),
    'Import into a local calendar.',
  )
  try {
    const cal = new ICAL.Component(ICAL.parse(value))
    check(cal.name === 'vcalendar', 'Choose an iCalendar file.')
    const zones = cal
      .getAllSubcomponents('vtimezone')
      .map((c) => String(c.getFirstPropertyValue('tzid')))
    const events: Entry[] = []
    const components = cal.getAllSubcomponents('vevent')
    const exceptions = new Map<string, ICAL.Component[]>()
    for (const c of components) {
      if (!c.hasProperty('recurrence-id')) continue
      const uid = String(c.getFirstPropertyValue('uid'))
      const list = exceptions.get(uid) || []
      list.push(c)
      exceptions.set(uid, list)
    }
    const civil = (t: ICAL.Time) => dayOffset(new Date(Date.UTC(t.year, t.month - 1, t.day)))
    const include = (e: ICAL.Event, from: ICAL.Time, until: ICAL.Time, recurring: boolean) => {
      const component = e.component
      if (
        component.getFirstPropertyValue('status') === 'CANCELLED' ||
        component.getFirstPropertyValue('transp') === 'TRANSPARENT'
      )
        return
      const convert = (time: ICAL.Time, field: string) => {
        const tz =
          component.getFirstProperty(field)?.getParameter('tzid') ||
          component.getFirstProperty('dtstart')?.getParameter('tzid')
        if (time.zone.tzid === 'UTC' || (tz && zones.includes(String(tz))))
          return time.toJSDate().toISOString()
        return instant(String(tz || s.zone), civil(time), time.hour * 60 + time.minute)
      }
      const start = convert(from, 'dtstart')
      const end = convert(until, 'dtend')
      if (Date.parse(end) <= Date.parse(start)) return
      for (const time of split(start, end, s.zone)) {
        if (recurring && (time.day < today - 30 || time.day > today + 365)) continue
        check(events.length < Limits.importEntries, 'Import up to 5,000 entries at a time.')
        const key = [account, e.uid || e.summary, start, time.day].join('|')
        events.push({
          id: 'ics_' + createHash('sha256').update(key).digest('hex'),
          account,
          title: (e.summary || 'Busy').trim().slice(0, 200) || 'Busy',
          ...time,
          kind: EventKind.Meeting,
          guests: [],
        })
      }
    }
    let scanned = 0
    for (const component of components) {
      if (
        component.hasProperty('recurrence-id') ||
        component.getFirstPropertyValue('status') === 'CANCELLED'
      )
        continue
      const uid = String(component.getFirstPropertyValue('uid'))
      const e = new ICAL.Event(component, { exceptions: exceptions.get(uid) || [] })
      exceptions.delete(uid)
      if (!e.isRecurring()) {
        include(e, e.startDate, e.endDate, false)
        continue
      }
      for (const rule of component.getAllProperties('rrule')) {
        const freq = String(rule.getFirstValue()).toUpperCase()
        check(
          !/FREQ=(SECONDLY|MINUTELY|HOURLY)/.test(freq),
          'Use daily or less frequent repeating events.',
        )
      }
      const sequence = e.iterator()
      for (let occurrence = sequence.next(); occurrence; occurrence = sequence.next()) {
        check(++scanned <= 100000, 'Too many recurring events. Import a smaller calendar.')
        if (civil(occurrence) > today + 367) break
        const { item, startDate, endDate } = e.getOccurrenceDetails(occurrence)
        include(item, startDate, endDate, true)
      }
    }
    for (const list of exceptions.values())
      for (const item of list) {
        if (item.getFirstPropertyValue('status') === 'CANCELLED') continue
        const e = new ICAL.Event(item, { exceptions: [] })
        include(e, e.startDate, e.endDate, false)
      }
    return events
  } catch (e) {
    if (e instanceof Problem) throw e
    throw new Problem('Check the dates and time zones in this iCalendar file.')
  }
}

export function exportCalendar(s: Snapshot, id: string) {
  check(
    s.accounts.some((a) => a.id === id),
    'Choose a calendar.',
  )
  const cal = new ICAL.Component('vcalendar')
  cal.updatePropertyWithValue('prodid', '-//Daymark//Calendar//EN')
  cal.updatePropertyWithValue('version', '2.0')
  const entries = [...s.events.filter((e) => e.account === id), ...project(s, id)]
  for (const [i, e] of entries.entries()) {
    const event = new ICAL.Event()
    event.uid =
      ('id' in e ? String(e.id) : 'busy-' + iso(e.day) + '-' + e.start + '-' + i) + '@daymark.local'
    event.summary = e.title
    event.component.updatePropertyWithValue('dtstamp', ICAL.Time.fromJSDate(new Date(), true))
    const { start, end } = interval(e, s.zone)
    event.startDate = ICAL.Time.fromJSDate(new Date(start), true)
    event.endDate = ICAL.Time.fromJSDate(new Date(end), true)
    cal.addSubcomponent(event.component)
  }
  return cal.toString() + '\r\n'
}
