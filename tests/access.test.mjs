import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { sessions, sessionSeconds } from '../server/storage/sessions.ts'
import { fixture, request, headers, link } from './helpers.mjs'
import { stateSchema } from '../shared/calendar/schema.ts'
import { guestPage } from '../shared/contracts.ts'

test('pairing survives a restart and logout revokes the browser', async (t) => {
  const app = await fixture(t, { access: 'paired' })
  const origin = app.owner
  const response = await request(origin + '/api/state')
  assert.equal(response.status, 401)
  assert.equal((await response.json()).code, 'pairing_required')
  const code = app.newCode()
  const paired = await request(origin + '/api/pair', { code })
  assert.ok(paired.ok)
  const set = paired.headers.get('set-cookie')
  assert.match(set, /HttpOnly/)
  assert.match(set, /SameSite=Lax/)
  const cookie = set.split(';')[0]
  assert.equal((await request(origin + '/api/pair', { code })).status, 401)
  await app.restart()
  const options = { headers: { ...headers, cookie } }
  const data = await fetch(app.owner + '/api/state', options)
  assert.equal(data.status, 200)
  assert.ok(stateSchema.parse(await data.json()).capabilities.paired)
  assert.equal((await fetch(app.owner + '/api/logout', { ...options, method: 'POST' })).status, 200)
  assert.equal((await fetch(app.owner + '/api/state', options)).status, 401)
})
test('new pairing codes invalidate previous codes and both credentials expire', () => {
  const db = new DatabaseSync(':memory:')
  try {
    let now = 0
    const access = sessions(db, () => now)
    const outdated = access.issue()
    const fresh = access.issue()
    assert.equal(access.redeem(outdated), undefined)
    now += 5 * 60000
    assert.equal(access.redeem(fresh), undefined)
    const session = access.redeem(access.issue())
    assert.ok(access.identify(session))
    now += sessionSeconds * 1000
    assert.equal(access.identify(session), undefined)
    const next = access.redeem(access.issue())
    access.revokeAll()
    assert.equal(access.identify(next), undefined)
  } finally {
    db.close()
  }
})
test('the public contract never includes owner metadata', async (t) => {
  const app = await fixture(t)
  const spec = link()
  await app.edit(1, { links: [spec] })
  const page = await (await request(app.guest + '/api/book/' + spec.id)).json()
  assert.ok(guestPage.safeParse(page).success)
  assert.equal(guestPage.safeParse({ ...page, events: [] }).success, false)
  assert.equal(stateSchema.safeParse({ ...(await app.state), events: [{ day: 7 }] }).success, false)
})
for (const provider of ['calendar', 'outlook']) {
  test(provider + ' can be configured locally without returning client credentials', async (t) => {
    const app = await fixture(t)
    const secret = 'fixture-only-' + crypto.randomUUID()
    const response = await request(app.owner + '/api/application', {
      provider,
      action: 'save',
      clientId: 'example-client',
      clientSecret: secret,
    })
    assert.equal(response.status, 200)
    const text = await response.text()
    assert.equal(text.includes(secret), false)
    assert.equal(text.includes('example-client'), false)
    await app.restart()
    const key = provider === 'calendar' ? 'google' : 'microsoft'
    assert.equal((await app.state).capabilities[key], true)
    const consent = await request(app.owner + '/api/connect', { provider, mail: false, write: false })
    const url = new URL((await consent.json()).url)
    assert.equal(url.searchParams.get('redirect_uri'), app.owner + '/oauth/' + provider)
    assert.equal(url.searchParams.get('client_id'), 'example-client')
    assert.equal(url.href.includes(secret), false)
    assert.doesNotMatch(
      url.searchParams.get('scope'),
      /Mail.Read|gmail\.readonly|Calendars.ReadWrite|calendar\.events$/,
    )
    assert.ok((await request(app.owner + '/api/application', { action: 'remove', provider })).ok)
    assert.equal((await app.state).capabilities[key], false)
  })
}
test('deployment-provided registration is not replaced from a browser', async (t) => {
  const app = await fixture(t, {
    env: { GOOGLE_CLIENT_ID: 'example-client', GOOGLE_CLIENT_SECRET: 'fixture-only' },
  })
  const response = await request(app.owner + '/api/application', {
    action: 'remove',
    provider: 'calendar',
  })
  assert.equal(response.status, 409)
  assert.deepEqual((await app.state).capabilities.managed, ['calendar'])
})

test('a cancelled authorization returns to the owner, consumes state and keeps provider data out of the URL', async (t) => {
  let sent = 0
  const app = await fixture(t, {
    env: { GOOGLE_CLIENT_ID: 'example', GOOGLE_CLIENT_SECRET: 'fixture-only' },
    transport: async () => {
      sent++
      throw Error('Unexpected request')
    },
  })
  const response = await request(app.owner + '/api/connect', {
    provider: 'calendar',
    mail: false,
    write: false,
  })
  const auth = new URL((await response.json()).url)
  const callback = new URL(auth.searchParams.get('redirect_uri'))
  callback.searchParams.set('state', auth.searchParams.get('state'))
  callback.searchParams.set('error', 'access_denied')
  const cancel = await fetch(callback, { redirect: 'manual' })
  assert.equal(cancel.status, 303)
  assert.equal(cancel.headers.get('Location'), '/#connection-failed')
  callback.searchParams.delete('error')
  callback.searchParams.set('code', 'fixture')
  const retry = await fetch(callback, { redirect: 'manual' })
  assert.equal(retry.headers.get('Location'), '/#connection-failed')
  assert.equal(sent, 0)
  assert.equal((await app.state).accounts.length, 2)
})
