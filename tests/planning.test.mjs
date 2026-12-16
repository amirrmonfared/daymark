import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  initial,
  briefing,
  focusPlan,
  defaultHours,
  localTime,
  openings,
  slotPlan,
  times,
  selectedChoice,
  planError,
  overlap,
  bookable,
  validate,
} from '../shared/calendar/index.ts'
import { refinePlan } from '../shared/calendar/refine.ts'
import { resolveRequest } from '../shared/calendar/requests.ts'
import { event, link, fixture, request } from './helpers.mjs'

const schedule = () => initial('Rae', 'Europe/Berlin')
const at = localTime('Europe/Berlin', new Date('2026-03-16T08:00:00Z'))
const day = at.today + 1
const entry = (plan) => plan.options[0].changes[0].after
const ask = (s, text, interpret) => resolveRequest({ schedule: s, day, at, text, interpret })

test('the daily brief merges overlaps and keeps a hidden source busy through its mirror', () => {
  const s = schedule()
  Object.assign(s.accounts[1], { show: false, checks: false })
  s.events = [
    event({ day, start: 600, duration: 120 }),
    event({ day, start: 630, account: 'home' }),
    event({ day, start: 690, duration: 90 }),
  ]
  const b = briefing(s, [day], at)
  assert.equal(b.covered, 180)
  assert.equal(b.overlaps, 90)
  assert.equal(b.count, 2)
  assert.equal(b.free, 360)
  assert.deepEqual(b.best, { day, start: 780, end: 1080 })
  s.accounts[1].online = false
  assert.deepEqual(briefing(s, [day], at).windows, [])
  assert.match(slotPlan(s, { days: [day], length: 30, at }).reason, /Personal/)
})

test('the gap iterator agrees with an independent quarter-hour grid for nested and off-grid events', () => {
  for (let sample = 0; sample < 80; sample++) {
    const s = schedule()
    const buffer = [0, 5, 15, 30][sample % 4]
    s.hours = { ...defaultHours, buffer }
    s.events = Array.from({ length: sample % 9 }, (_, i) =>
      event({
        day,
        start: 450 + ((sample * 67 + i * 131) % 660),
        duration: 15 + ((i * 29 + sample) % 90),
        account: i % 2 ? 'work' : 'home',
      }),
    )
    for (const length of [15, 30, 75, 120]) {
      const expected = []
      for (let start = 540; start + length <= 1080; start += 15)
        if (
          s.events.every(
            (e) => start + length + buffer <= e.start || e.start + e.duration + buffer <= start,
          )
        )
          expected.push(start)
      assert.deepEqual(times(s, { day, owner: 'work', length, at }), expected)
    }
  }
})

test('before, after, between and exact starts intersect with hours, duration and notice', async () => {
  const s = schedule()
  s.hours = { start: 600, end: 1020, buffer: 15, preferred: 'afternoon' }
  s.events = [event({ day, account: 'home', start: 750 })]
  assert.deepEqual(openings(s, { day, owner: 'work', at }), [
    { day, start: 600, end: 735 },
    { day, start: 825, end: 1020 },
  ])
  assert.equal(entry((await ask(s, 'Protect 30 minutes tomorrow')).plan).start, 825)
  assert.equal(entry((await ask(s, 'Protect 30 minutes tomorrow before 11am')).plan).start, 600)
  assert.equal((await ask(s, 'Block 60 minutes tomorrow between 12pm and 2pm')).plan.options.length, 0)
  assert.equal((await ask(s, 'Block 30 minutes tomorrow at 9am')).plan.options.length, 0)
  assert.equal((await ask(s, 'Block 45 minutes tomorrow at 4:30pm')).plan.options.length, 0)
  assert.equal((await ask(s, 'Block 45 minutes tomorrow at 10am by 10:30am')).type, 'answer')
  assert.equal(entry((await ask(s, 'Block 30 minutes tomorrow between 1:15 and 4pm')).plan).start, 825)
  assert.equal(bookable(s, link({ buffer: 0 }), day, at)[0], 540)
})

test('a booking closes a single-use link across days while reusable links stay open', () => {
  const s = schedule()
  const single = link({ once: true })
  s.events = [event({ day, link: single.id })]
  assert.deepEqual(bookable(s, single, day + 1, at), [])
  assert.ok(bookable(s, { ...single, once: false }, day + 1, at).length)
  assert.ok(bookable(s, link({ once: true }), day + 1, at).length)
})

test('refinement retains the selected subject, duration and hard constraints, including after a no fit', async () => {
  const s = schedule()
  const first = (await ask(s, 'Protect 45 minutes tomorrow before noon for writing')).plan
  const second = refinePlan(s, first, 1, '30 minutes later', at)
  assert.equal(entry(second).start, first.options[1].changes[0].after.start + 30)
  assert.equal(entry(second).duration, 45)
  const blocked = refinePlan(s, second, 0, '90 minutes later', at)
  assert.equal(blocked.options.length, 0)
  const revised = refinePlan(s, blocked, 0, 'after 1pm on Personal', at)
  assert.equal(entry(revised).start, 780)
  assert.equal(entry(revised).account, 'home')
  assert.equal(entry(revised).title, 'writing')
  assert.equal(entry(revised).day, day)
  assert.equal(entry(refinePlan(s, revised, 0, 'Shorter', at)).duration, 30)
  assert.equal(
    planError(s, revised, revised.options[0].changes, { today: day, now: 800 }).includes('passed'),
    true,
  )
  s.goal += 60
  assert.match(refinePlan(s, revised, 0, 'later', at), /changed/)
  assert.equal(s.events.length, 0)
})

test('weekly plans honor exclusions, goal remainders and minimum separation', () => {
  const s = schedule()
  const plan = focusPlan(s, day, at)
  assert.equal(plan.options.length, 2)
  const full = plan.options[1]
  assert.equal(
    full.changes.reduce((n, c) => n + c.after.duration, 0),
    s.goal,
  )
  assert.equal(validate(s, full.changes, plan.revision), '')
  for (const { after } of full.changes)
    assert.ok(full.changes.every((c) => c.after === after || !overlap(c.after, after, 30)))
  const skip = new Set([full.changes[0].after.id])
  assert.equal(selectedChoice(plan, 1, skip).changes.length, full.changes.length - 1)
  assert.equal(full.changes.length, 7)
  s.goal = 60
  s.events = [event({ day, duration: 45, kind: 'focus' })]
  assert.equal(entry(focusPlan(s, day, at)).duration, 15)
})

test('calendar selection needs an explicit destination and ambiguous names require clarification', async () => {
  const s = schedule()
  s.accounts[0].name = 'Studio'
  const model = async () => ({
    action: 'create',
    calendar: 'Work',
    title: 'Unmentioned name',
    period: 'afternoon',
    day: 'friday',
    minutes: 200,
  })
  const e = entry(
    (await ask(s, 'Reserve 75 minutes tomorrow morning for architecture work', model)).plan,
  )
  assert.equal(e.title, 'architecture work')
  assert.equal(e.account, 'work')
  assert.equal(e.start, 540)
  s.accounts.push({ ...s.accounts[1], id: 'advisory' })
  assert.equal((await ask(s, 'Book a call on Personal tomorrow', model)).type, 'answer')
})

test('pinned items, prep limits, read-only questions and source title matching survive misleading inference', async () => {
  const s = schedule()
  s.events = [
    event({ day, start: 720, title: 'Board', pinned: true }),
    event({ day, start: 840, title: 'Design', duration: 45 }),
  ]
  const model = async () => ({ action: 'move', title: 'Design', minutes: 150, day: 'week' })
  assert.equal((await ask(s, 'When is Board this week?', model)).answer.items[0].title, 'Board')
  assert.equal((await ask(s, 'Move Boardwalk to Wednesday', model)).type, 'answer')
  assert.equal((await ask(s, 'Do not book Design', model)).type, 'answer')
  assert.equal(entry((await ask(s, 'Move Design to Wednesday', model)).plan).duration, 45)
  assert.equal((await ask(s, 'Prep for Board tomorrow after 3pm', model)).plan.options.length, 0)
  const prep = entry((await ask(s, 'Prep for Board tomorrow before 11am')).plan)
  assert.equal(prep.start + prep.duration, 660)
})

test('rule changes persist through restart and undo and do not silently change booking link hours', async (t) => {
  const f = await fixture(t)
  const hours = { start: 600, end: 990, buffer: 15, preferred: 'morning' }
  assert.equal((await f.edit(1, { hours: { ...hours, end: 500 } })).status, 400)
  assert.ok((await f.edit(1, { hours, links: [link()] })).ok)
  await f.restart()
  const saved = await f.state
  assert.deepEqual(saved.hours, hours)
  assert.equal(saved.links[0].from, 540)
  assert.ok((await request(f.owner + '/api/undo', { version: saved.version })).ok)
  assert.equal((await f.state).hours, undefined)
})
