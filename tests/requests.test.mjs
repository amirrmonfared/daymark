import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, localTime, EventKind, iso } from '../shared/calendar/index.ts'
import { resolveRequest, Result } from '../shared/calendar/requests.ts'
import { event, link, fixture, request } from './helpers.mjs'

const schedule = initial('Owner', 'Europe/Berlin')
const at = localTime(schedule.zone, new Date('2026-03-16T08:00:00Z'))
const day = at.today
const ask = (text, opts = {}) => resolveRequest({ schedule, day, at, text, ...opts })
test('explicit time and duration override model suggestions and only produce a proposal', async () => {
  const original = structuredClone(schedule)
  const result = await ask('Book 45 minutes tomorrow at 3:15pm', {
    interpret: async (...args) => {
      assert.deepEqual(args, ['Book 45 minutes tomorrow at 3:15pm'])
      return {
        action: 'create',
        day: 'friday',
        period: 'morning',
        minutes: 30,
        time: '11:00',
        title: 'Catch up',
      }
    },
  })
  assert.equal(result.type, Result.Plan)
  const entry = result.plan.options[0].changes[0].after
  assert.deepEqual(
    [entry.kind, entry.day, entry.start, entry.duration],
    [EventKind.Meeting, day + 1, 915, 45],
  )
  assert.deepEqual(schedule, original)
})
test('invalid input, pinned commitments and ambiguous names do not produce changes', async () => {
  for (const text of [
    'Find 0 minutes tomorrow',
    'Find 4h at 12:67',
    'Book 90m at 13pm',
    'protect 10 hours',
  ]) {
    const response = await ask(text)
    assert.equal(response.type, Result.Answer)
    assert.match(response.answer.text, /duration/)
  }
  const events = [event({ title: 'Weekly review', day: day + 1, pinned: true })]
  const move = () => ask('Move weekly review to Friday', { schedule: { ...schedule, events } })
  assert.match((await move()).answer.text, /pinned/)
  events.push(event({ title: 'Weekly review', day: day + 2 }))
  assert.equal((await move()).answer.items.length, 2)
})
test('navigation and weekly focus use local rules without a model round trip', async () => {
  const opts = { interpret: () => assert.fail('Unexpected inference') }
  assert.equal((await ask('Open my inbox', opts)).type, Result.Inbox)
  assert.equal((await ask('Scheduling links', opts)).type, Result.Links)
  const action = await ask('Plan my week', opts)
  assert.equal(action.type, Result.Plan)
  assert.ok(
    action.plan.options[0].changes.every((c) => c.after.kind === EventKind.Focus && c.after.day >= day),
  )
  const focus = await ask('Find 1.5 hours next Monday')
  assert.equal(iso(focus.plan.options[0].changes[0].after.day), '2026-03-23')
  assert.equal(focus.plan.options[0].changes[0].after.duration, 90)
})
test('simultaneous booking pages use the configured clock and zone independently', async (t) => {
  const clock = () => new Date('2026-03-16T16:30:00Z')
  const [east, west] = await Promise.all(
    ['Asia/Tokyo', 'America/Los_Angeles'].map((zone) => fixture(t, { clock, zone })),
  )
  const spec = link()
  const slots = async (app) => (await (await request(app.guest + '/api/book/' + spec.id)).json()).slots
  await Promise.all([east, west].map((app) => app.edit(1, { links: [spec] })))
  const [tokyo, la] = await Promise.all([slots(east), slots(west)])
  assert.equal(tokyo[0], '2026-03-17T00:00:00Z')
  assert.equal(la[0], '2026-03-16T17:30:00Z')
  assert.deepEqual(await slots(east), tokyo)
})

test('the local model receives the typed request alone and bad output falls back to local rules', async (t) => {
  const prompts = []
  const transport = async (url, options) => {
    prompts.push([url, JSON.parse(options.body).messages])
    return Response.json({ message: { content: JSON.stringify({ action: 'invalid' }) } })
  }
  const app = await fixture(t, { env: { DAYMARK_OLLAMA_MODEL: 'fixture' }, transport })
  await app.edit(1, { events: [event({ title: 'Private appointment' })] })
  const text = 'Find an hour Friday'
  const response = await request(app.owner + '/api/intent', { text })
  assert.deepEqual(await response.json(), { intent: null })
  assert.equal(prompts.length, 1)
  const [[url, messages]] = prompts
  assert.equal(url, 'http://127.0.0.1:11434/api/chat')
  assert.equal(messages.length, 2)
  assert.equal(messages[0].role, 'system')
  assert.deepEqual(messages[1], { role: 'user', content: text })
  assert.doesNotMatch(JSON.stringify(messages), /Private appointment|Alex Rivera/)
})
