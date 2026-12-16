import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, event, request, link, headers } from './helpers.mjs'
import {
  localTime,
  initial,
  focusPlan,
  validate,
  updated,
  bookable,
  slotPlan,
  dayOffset,
  project,
} from '../shared/calendar/index.ts'
import { instant, split } from '../server/time.ts'
import { parseCalendar, exportCalendar } from '../server/ical.ts'

test('edits survive restart, reject stale versions, and can be undone once', async (t) => {
  const f = await fixture(t)
  const e = event()
  assert.equal((await f.edit(1, { events: [e] })).status, 200)
  await f.restart()
  assert.deepEqual((await f.state).events, [e])
  assert.equal((await f.edit(1, { events: [] })).status, 409)
  assert.equal((await f.edit(2, { events: [e, event()] })).status, 409)
  assert.equal((await request(f.owner + '/api/undo', { version: 2 })).status, 200)
  assert.equal((await f.state).events.length, 0)
  assert.equal((await request(f.owner + '/api/undo', { version: 3 })).status, 409)
})
test('booking listeners expose availability only and serialize competing reservations', async (t) => {
  const f = await fixture(t)
  const l = link()
  const e = event({ account: 'home', note: 'confidential', guests: ['private@example.org'] })
  const accounts = (await f.state).accounts
  accounts[1].show = false
  accounts[1].checks = false
  assert.equal((await f.edit(1, { events: [e], links: [l], accounts })).status, 200)
  const path = f.guest + '/api/book/' + l.id
  const page = await (await request(path)).json()
  assert.deepEqual(Object.keys(page).sort(), ['length', 'owner', 'rules', 'slots', 'title', 'zone'])
  assert.ok(!JSON.stringify(page).includes('confidential'))
  for (const minute of [570, 600, 630, 660])
    assert.ok(!page.slots.includes(instant('UTC', e.day, minute)))
  assert.ok(page.slots.includes(instant('UTC', e.day, 540)))
  const data = { start: page.slots[0], name: 'Sam', email: 'sam@example.org', rules: page.rules }
  assert.equal((await request(path, { ...data, email: 'wrong' })).status, 400)
  const results = await Promise.all([request(path, data), request(path, data)])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  const after = await f.state
  assert.equal(after.canUndo, false)
  assert.equal(after.events.length, 2)
  assert.equal(after.events[1].pinned, true)
  assert.equal((await request(f.guest + '/api/state')).status, 404)
  assert.equal((await request(f.guest + '/api/export?id=work')).status, 404)
  assert.equal((await request(f.guest + '/api/edit', {})).status, 404)
  assert.equal((await fetch(f.owner + '/api/state')).status, 403)
  assert.equal(
    (await fetch(f.owner + '/api/state', { headers: { ...headers, origin: f.guest } })).status,
    403,
  )
})
test('single-use link is invalidated on confirmation and changed rules reject stale slots', async (t) => {
  const f = await fixture(t)
  const l = link({ once: true })
  const path = f.guest + '/api/book/' + l.id
  await f.edit(1, { links: [l] })
  const page = await (await request(path)).json()
  const data = { name: 'Morgan', email: 'm@example.org', start: page.slots[0], rules: page.rules }
  await f.edit(2, { links: [{ ...l, name: 'Different meeting' }] })
  assert.equal((await request(path, data)).status, 409)
  data.rules = (await (await request(path)).json()).rules
  assert.equal((await request(path, data)).status, 200)
  assert.equal((await request(path)).status, 404)
  assert.equal((await request(path, { ...data, start: page.slots[3] })).status, 404)
})
test('provider control fields and remote IDs cannot be fabricated by an edit', async (t) => {
  const f = await fixture(t)
  const s = await f.state
  s.accounts[0].write = true
  assert.equal((await f.edit(1, { accounts: s.accounts })).status, 409)
  assert.equal((await f.edit(1, { events: [event({ external: true })] })).status, 400)
  assert.equal((await f.edit(1, { events: [event({ link: link().id })] })).status, 400)
  assert.equal((await f.edit(1, { events: [event({ start: 1435 })] })).status, 409)
})
test('focus suggestions respect pinned meetings, stale revisions and offline sources', () => {
  const at = localTime('UTC', new Date('2030-01-07T08:30:00Z'))
  const { today } = at
  const s = initial()
  s.events = [event({ pinned: true, day: today, start: 540, duration: 180 })]
  const plan = focusPlan(s, today, at)
  const changes = plan.options[0].changes
  assert.equal(changes[0].after.start, 720)
  assert.equal(validate(s, changes, plan.revision), '')
  assert.equal(updated(s.events, changes).length, 6)
  s.accounts[1].online = false
  assert.match(validate(s, changes, plan.revision), /changed/)
  assert.equal(slotPlan(s, { days: [today], length: 60, at }).options.length, 0)
  assert.deepEqual(bookable(s, link(), today, at), [])
})
test('timezone conversion handles seasonal shifts, gaps, ambiguous times and overnight intervals', () => {
  const day = (iso) => dayOffset(new Date(iso))
  assert.throws(() => instant('America/New_York', day('2026-03-08'), 150))
  assert.throws(() => instant('America/New_York', day('2026-11-01'), 90))
  assert.equal(instant('America/New_York', day('2026-07-07'), 540), '2026-07-07T13:00:00Z')
  assert.deepEqual(
    split('2026-01-02T23:45Z', '2026-01-03T01:00Z', 'UTC').map((t) => t.duration),
    [15, 60],
  )
})
test('iCalendar exports strip notes, guests and names from Busy copies and round trip times', () => {
  const s = initial('Host', 'UTC')
  s.events = [event({ account: 'home', guests: ['Pat'], note: 'hidden' })]
  const content = exportCalendar(s, 'work')
  assert.match(content, /SUMMARY:Busy/)
  assert.doesNotMatch(content, /Private review|Pat|hidden/)
  const [e] = parseCalendar(content, 'work', s)
  assert.deepEqual(project(s, 'work')[0], {
    day: e.day,
    duration: e.duration,
    start: e.start,
    title: e.title,
  })
  assert.throws(
    () => parseCalendar(content.replace('END:VEVENT', 'RRULE:FREQ=SECONDLY\r\nEND:VEVENT'), 'work', s),
    /repeating/,
  )
})
test('imports are durable and repeated uploads do not add duplicates', async (t) => {
  const f = await fixture(t)
  const s = initial('Host', 'UTC')
  s.events = [event()]
  const text = exportCalendar(s, 'work')
  const input = { id: 'work', version: 1, text }
  assert.equal((await request(f.owner + '/api/import', input)).status, 200)
  assert.equal((await request(f.owner + '/api/import', { ...input, version: 2 })).status, 400)
  assert.equal((await f.state).events.length, 1)
})

test('recurrences expand with exclusions and moved exceptions in the host zone', () => {
  const at = localTime('UTC', new Date('2030-01-07T08:30:00Z'))
  const { today } = at
  const content = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:weekly',
    'DTSTART;TZID=America/New_York:20300107T100000',
    'DTEND;TZID=America/New_York:20300107T110000',
    'RRULE:FREQ=WEEKLY;COUNT=4',
    'EXDATE;TZID=America/New_York:20300114T100000',
    'SUMMARY:Planning',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:weekly',
    'RECURRENCE-ID;TZID=America/New_York:20300121T100000',
    'DTSTART;TZID=America/New_York:20300121T120000',
    'DTEND;TZID=America/New_York:20300121T130000',
    'SUMMARY:Moved',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
  const events = parseCalendar(content, 'work', initial('Host', 'UTC'), at)
  assert.deepEqual(
    events.map((e) => [e.day - today, e.title, e.start]),
    [
      [0, 'Planning', 900],
      [14, 'Moved', 1020],
      [21, 'Planning', 900],
    ],
  )
})
