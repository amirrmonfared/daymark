import test from 'node:test'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { dir, event } from './helpers.mjs'
import { Store } from '../server/storage/store.ts'
import { commands } from '../server/calendar/commands.ts'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { connections } from '../server/integrations/connections.ts'
import { sync as refresh } from '../server/integrations/sync.ts'
import { responses } from './provider-fixtures.mjs'
import { revision } from '../shared/calendar/index.ts'

const env = {
  GOOGLE_CLIENT_ID: 'fixture-google',
  GOOGLE_CLIENT_SECRET: 'fixture',
  MICROSOFT_CLIENT_ID: 'fixture-microsoft',
  MICROSOFT_CLIENT_SECRET: 'fixture',
}
function setup(t) {
  const path = dir()
  const db = new Store(path, 'Host', 'UTC')
  const inspect = new DatabaseSync(join(path, 'daymark.sqlite'), { readOnly: true })
  t.after(() => inspect.close())
  t.after(() => {
    db.close()
    rmSync(path, { recursive: true, force: true })
  })
  const { calls, config, transport } = responses()
  const flow = connections({ store: db, env, transport })
  return {
    db,
    inspect,
    config,
    calls,
    transport,
    connect: (provider, write = false, mail = false) => connectAccount(db, flow, provider, write, mail),
    sync: () => refresh({ store: db, open: flow.open }),
  }
}
async function connectAccount(db, flow, provider, write, mail) {
  const auth = new URL(flow.begin({ provider, write, mail }, 'http://127.0.0.1:4178', 'owner').url)
  assert.equal(auth.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(/Mail.Read|gmail\.readonly/.test(auth.searchParams.get('scope')), mail)
  const redirect = new URL(auth.searchParams.get('redirect_uri'))
  redirect.searchParams.set('state', auth.searchParams.get('state'))
  redirect.searchParams.set('code', 'test')
  await flow.finish(redirect, 'owner')
  await assert.rejects(flow.finish(redirect, 'owner'))
  return db.read().snapshot.accounts.at(-1)
}
test('multiple OAuth accounts, opt-in mail, encrypted refresh credentials and no read-only writes', async (t) => {
  const { db, inspect, calls, config, connect, sync } = setup(t)
  const first = await connect('calendar', false, true)
  config.email = 'other@example.org'
  await connect('calendar')
  await connect('outlook', false, true)
  const { snapshot } = await sync()
  assert.equal(snapshot.accounts.length, 5)
  assert.equal(snapshot.events.length, 3)
  assert.ok(snapshot.events.every((e) => e.external && e.pinned && e.start === 540))
  assert.equal(snapshot.messages.length, 2)
  assert.equal(snapshot.messages[0].email, 'lee@example.org')
  assert.equal(db.credentials.token(first.id).refresh, 'fixture-refresh')
  assert.ok(!JSON.stringify(snapshot).includes('fixture-refresh'))
  assert.ok(
    !Buffer.from(inspect.prepare('SELECT encrypted FROM connections LIMIT 1').get().encrypted).includes(
      'fixture-refresh',
    ),
  )
  assert.deepEqual(calls, [])
  const p = db.read()
  assert.throws(
    () => commands(db).edit({ version: p.version, label: 'Invalid', detail: '', patch: { events: [] } }),
    /source/,
  )
  commands(db).disconnect(first.id, p.version)
  assert.throws(() => db.credentials.token(first.id))
  assert.ok(!db.read().snapshot.messages.some((m) => m.via === first.id))
})
for (const provider of ['calendar', 'outlook']) {
  test(
    provider + ' publishes redacted Busy intervals only once and reconciles moves and removal',
    async (t) => {
      const { db, calls, config, connect, sync } = setup(t)
      const dest = await connect(provider, true)
      await connect(provider === 'calendar' ? 'outlook' : 'calendar')
      let p = await sync()
      const e = event({ account: 'home', note: 'confidential', guests: ['private@example.org'] })
      p.snapshot.accounts[1].mirrorTo.push(dest.id)
      p.snapshot.events.push(e)
      db.commit({ previous: p, snapshot: p.snapshot })
      p = await sync()
      assert.ok(p.snapshot.accounts.every((a) => a.online))
      assert.equal(calls.length, 1)
      assert.equal(calls[0].body.summary || calls[0].body.subject, 'Busy')
      assert.doesNotMatch(JSON.stringify(calls), /confidential|private@example.org|Private review/)
      const rev = revision(p.snapshot)
      p = await sync()
      assert.equal(revision(p.snapshot), rev)
      assert.equal(calls.length, 1)
      p.snapshot.events.find((x) => x.id === e.id).start += 30
      db.commit({ previous: p, snapshot: p.snapshot })
      p = await sync()
      assert.equal(calls[1].method, 'PATCH')
      p.snapshot.accounts[1].mirrorTo = []
      db.commit({ previous: p, snapshot: p.snapshot })
      config.fail = true
      p = await sync()
      assert.ok(p.snapshot.accounts.some((a) => !a.online))
      assert.equal(calls.length, 2)
      config.fail = false
      await sync()
      assert.equal(calls[2].method, 'DELETE')
      assert.equal(calls.length, 3)
    },
  )
}

for (const provider of ['calendar', 'outlook']) {
  test(
    provider + ' keeps the last complete calendar and defers writes after an incomplete page',
    async (t) => {
      const { db, sync, connect, calls, config } = setup(t)
      const account = await connect(provider, true)
      const previous = await sync()
      const before = previous.snapshot.events.filter((e) => e.external)
      assert.equal(before.length, 1)
      previous.snapshot.events.push(event({ account: account.id }))
      db.commit({ previous, snapshot: previous.snapshot })
      config.malformed = true
      const { snapshot } = await sync()
      assert.equal(snapshot.accounts.at(-1).online, false)
      assert.deepEqual(
        snapshot.events.filter((e) => e.external),
        before,
      )
      assert.deepEqual(calls, [])
    },
  )
  test(provider + ' binds consent to its issuing browser and expiry', async (t) => {
    const { db, transport } = setup(t)
    let now = 0
    const flow = connections({ store: db, env, transport, now: () => now })
    const url = new URL(
      flow.begin({ provider, write: false, mail: false }, 'http://127.0.0.1:4178', 'first').url,
    )
    const callback = new URL(url.searchParams.get('redirect_uri'))
    callback.searchParams.set('state', url.searchParams.get('state'))
    callback.searchParams.set('code', 'test')
    await assert.rejects(flow.finish(callback, 'second'), /expired/)
    now = 10 * 60 * 1000
    await assert.rejects(flow.finish(callback, 'first'), /expired/)
    assert.equal(db.read().snapshot.accounts.length, 2)
  })
}
