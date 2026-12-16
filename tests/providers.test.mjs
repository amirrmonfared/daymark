import test from 'node:test'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { dir, event } from './helpers.mjs'
import { Store } from '../server/store.ts'
import { Connections, sync } from '../server/providers.ts'
import { tick, today, iso, revision } from '../src/model.ts'

function setup(t) {
  tick('UTC')
  const path = dir()
  const db = new Store(path, 'Host', 'UTC')
  t.after(() => {
    db.db.close()
    rmSync(path, { recursive: true, force: true })
  })
  for (const key of [
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'MICROSOFT_CLIENT_ID',
    'MICROSOFT_CLIENT_SECRET',
  ])
    process.env[key] = 'fixture'
  return db
}
async function connect(db, provider, write = false, mail = false) {
  const flow = new Connections()
  const auth = new URL(flow.begin({ provider, write, mail }, 'http://127.0.0.1:4178').url)
  assert.equal(auth.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(/Mail.Read|gmail\.readonly/.test(auth.searchParams.get('scope')), mail)
  const redirect = new URL(auth.searchParams.get('redirect_uri'))
  redirect.searchParams.set('state', auth.searchParams.get('state'))
  redirect.searchParams.set('code', 'test')
  await flow.finish(db, redirect)
  await assert.rejects(flow.finish(db, redirect))
  return db.read().snapshot.accounts.at(-1)
}
function responses(t) {
  const calls = []
  const config = { fail: false, email: 'host@example.org' }
  const start = iso(today + 2) + 'T09:00:00'
  const end = iso(today + 2) + 'T10:00:00'
  const remote = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const u = new URL(url)
    const { method } = options
    if (u.pathname.endsWith('/token'))
      return Response.json({ refresh_token: 'fixture-refresh', access_token: 'fixture-access' })
    if (u.pathname.endsWith('/userinfo') || u.pathname.endsWith('/me'))
      return Response.json({ email: config.email })
    if (method !== 'GET') {
      const body = options.body ? JSON.parse(options.body) : null
      calls.push({ url, method, body })
      if (method === 'DELETE') return new Response(null, { status: 204 })
      const id = body.id || 'remote-' + calls.length
      if (method === 'POST') remote.push({ ...body, id })
      return Response.json({ id: method === 'PATCH' ? u.pathname.split('/').at(-1) : id })
    }
    if (u.pathname.endsWith('/calendarView')) {
      if (config.fail) return new Response(null, { status: 503 })
      return Response.json({
        value: [
          {
            id: 'slot',
            subject: 'Private legal meeting',
            start: { dateTime: start },
            end: { dateTime: end },
          },
          { id: 'free', showAs: 'free' },
          ...remote.filter((r) => r.subject),
        ],
      })
    }
    if (u.pathname.endsWith('/events')) {
      if (!u.searchParams.get('pageToken'))
        return Response.json({
          items: [{ id: 'gone', status: 'cancelled' }],
          nextPageToken: 'next-page',
        })
      return Response.json({
        items: [
          {
            id: 'session',
            summary: 'Customer interview',
            start: { dateTime: start + 'Z' },
            end: { dateTime: end + 'Z' },
          },
          ...remote.filter((r) => r.summary),
        ],
      })
    }
    if (u.hostname.includes('gmail')) {
      if (u.pathname.endsWith('/messages')) return Response.json({ messages: [{ id: 'sample1' }] })
      return Response.json({
        payload: {
          headers: [
            { name: 'From', value: 'Lee <lee@example.org>' },
            { name: 'Subject', value: 'Lunch next Tuesday?' },
          ],
        },
        snippet: 'Can we catch up?',
      })
    }
    if (u.pathname.endsWith('/inbox/messages'))
      return Response.json({
        value: [
          {
            id: 'flag1',
            from: { emailAddress: { name: 'Pat', address: 'pat@example.org' } },
            subject: 'Review',
            bodyPreview: 'Do you have 30 minutes?',
          },
        ],
      })
    throw new Error('Unexpected request')
  })
  return { calls, config }
}

test('multiple OAuth accounts, opt-in mail, encrypted refresh credentials and no read-only writes', async (t) => {
  const db = setup(t)
  const { calls, config } = responses(t)
  const first = await connect(db, 'calendar', false, true)
  config.email = 'other@example.org'
  await connect(db, 'calendar')
  await connect(db, 'outlook', false, true)
  const { snapshot } = await sync(db)
  assert.equal(snapshot.accounts.length, 5)
  assert.equal(snapshot.events.length, 3)
  assert.ok(snapshot.events.every((e) => e.external && e.pinned && e.start === 540))
  assert.equal(snapshot.messages.length, 2)
  assert.equal(snapshot.messages[0].email, 'lee@example.org')
  assert.equal(db.token(first.id).refresh, 'fixture-refresh')
  assert.ok(!JSON.stringify(snapshot).includes('fixture-refresh'))
  assert.ok(
    !Buffer.from(db.db.prepare('SELECT encrypted FROM connections LIMIT 1').get().encrypted).includes(
      'fixture-refresh',
    ),
  )
  assert.deepEqual(calls, [])
  const p = db.read()
  assert.throws(
    () => db.edit({ version: p.version, label: 'Invalid', detail: '', patch: { events: [] } }),
    /source/,
  )
  db.remove(first.id, p.version)
  assert.throws(() => db.token(first.id))
  assert.ok(!db.read().snapshot.messages.some((m) => m.via === first.id))
})
for (const provider of ['calendar', 'outlook']) {
  test(
    provider + ' publishes redacted Busy intervals only once and reconciles moves and removal',
    async (t) => {
      const db = setup(t)
      const { calls, config } = responses(t)
      const dest = await connect(db, provider, true)
      await connect(db, provider === 'calendar' ? 'outlook' : 'calendar')
      let p = await sync(db)
      const e = event({ account: 'home', note: 'confidential', guests: ['private@example.org'] })
      p.snapshot.accounts[1].mirrorTo.push(dest.id)
      p.snapshot.events.push(e)
      db.write(p, p.snapshot)
      p = await sync(db)
      assert.ok(p.snapshot.accounts.every((a) => a.online))
      assert.equal(calls.length, 1)
      assert.equal(calls[0].body.summary || calls[0].body.subject, 'Busy')
      assert.doesNotMatch(JSON.stringify(calls), /confidential|private@example.org|Private review/)
      const rev = revision(p.snapshot)
      p = await sync(db)
      assert.equal(revision(p.snapshot), rev)
      assert.equal(calls.length, 1)
      p.snapshot.events.find((x) => x.id === e.id).start += 30
      db.write(p, p.snapshot)
      p = await sync(db)
      assert.equal(calls[1].method, 'PATCH')
      p.snapshot.accounts[1].mirrorTo = []
      db.write(p, p.snapshot)
      config.fail = true
      p = await sync(db)
      assert.ok(p.snapshot.accounts.some((a) => !a.online))
      assert.equal(calls.length, 2)
      config.fail = false
      await sync(db)
      assert.equal(calls[2].method, 'DELETE')
      assert.equal(calls.length, 3)
    },
  )
}
