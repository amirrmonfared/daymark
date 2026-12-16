import assert from 'node:assert/strict'
import { responses } from './provider-fixtures.mjs'
import { headers } from './helpers.mjs'

// Consent is fulfilled by Playwright. Every subsequent server request uses an
// in-memory directory. No real account, mail service or provider keys are used.
export function testDirectory() {
  const identities = new Map()
  for (const [name, provider, mail, write] of [
    ['studio', 'calendar', true, true],
    ['advisory', 'calendar', false, false],
    ['family', 'outlook', true, false],
  ]) {
    const fake = responses()
    fake.config.email = name + '@example.org'
    identities.set(name, { ...fake, provider, mail, write, generation: 0 })
  }
  const grants = new Map()
  const tokens = new Map()
  const transport = async (url, options) => {
    if (new URL(url).pathname.endsWith('/token')) {
      const body = options.body
      const grant = body.get('code') ?? body.get('refresh_token')
      const identity = grants.get(grant)
      assert.ok(identity)
      grants.delete(grant)
      const key = identity.config.email + '-' + ++identity.generation
      grants.set('offline-' + key, identity)
      tokens.set('test-' + key, identity)
      return Response.json({ refresh_token: 'offline-' + key, access_token: 'test-' + key })
    }
    const id = tokens.get(new Headers(options.headers).get('authorization')?.slice(7))
    assert.ok(id)
    if (options.method !== 'GET') assert.ok(id.write)
    if (/gmail|inbox/.test(url)) assert.ok(id.mail)
    return id.transport(url, options)
  }
  function consent(page, origin) {
    return page.route('https://**/*', async (route) => {
      const url = new URL(route.request().url())
      const google = url.hostname === 'accounts.google.com'
      if (!google && url.hostname !== 'login.microsoftonline.com') return route.abort()
      const redirect = new URL(url.searchParams.get('redirect_uri'))
      const provider = google ? 'calendar' : 'outlook'
      assert.equal(redirect.href, origin + '/oauth/' + provider)
      redirect.searchParams.set('state', url.searchParams.get('state'))
      const scopes = url.searchParams.get('scope').split(' ')
      const mail = scopes.some((scope) => /Mail.Read|gmail.readonly/.test(scope))
      const write = scopes.some((scope) => /Calendars.ReadWrite|calendar.events$/.test(scope))
      let body = '<h1>Isolated calendar account</h1>'
      for (const id of identities.values()) {
        if (id.provider !== provider || id.mail !== mail || id.write !== write) continue
        const code = crypto.randomUUID()
        grants.set(code, id)
        redirect.searchParams.set('code', code)
        body +=
          '<a href="' + redirect.href.replaceAll('&', '&amp;') + '">Allow ' + id.config.email + '</a>'
      }
      redirect.searchParams.delete('code')
      redirect.searchParams.set('error', 'access_denied')
      body += '<a href="' + redirect.href.replaceAll('&', '&amp;') + '">Cancel</a>'
      return route.fulfill({ contentType: 'text/html', body })
    })
  }
  return { transport, identities, consent }
}

export async function accountJourney(page, owner, directory, capture) {
  const press = (name) => page.getByRole('button', { name, exact: true }).click()
  const toggle = (name) => page.getByRole('switch', { name, exact: true }).click()
  const state = async () => {
    const response = await page.request.get(owner + '/api/state', { headers })
    assert.equal(response.status(), 200)
    return response.json()
  }
  const sync = async () => {
    const ready = page.waitForResponse(owner + '/api/sync')
    await press('Sync now')
    assert.equal((await ready).status(), 200)
    await page.getByRole('button', { name: 'Sync now' }).waitFor()
  }
  await directory.consent(page, owner)
  await press('Connect Google Calendar')
  await page.getByRole('link', { name: 'Cancel' }).click()
  await page.getByText(/Connection incomplete/).waitFor()
  assert.equal((await state()).accounts.length, 2)
  await page.getByText('Close', { exact: true }).click()
  for (const [name, id] of directory.identities) {
    await press('Add calendar account')
    if (id.mail) await toggle('Include inbox')
    if (id.write) await toggle('Allow calendar writes')
    await press(id.provider === 'calendar' ? 'Connect Google Calendar' : 'Connect Microsoft Outlook')
    await page.getByRole('link', { name: 'Allow ' + id.config.email }).click()
    await page.getByRole('button', { name: name + ' account settings' }).waitFor()
  }
  const { accounts, events, messages } = await state()
  assert.equal(accounts.length, 5)
  assert.equal(messages.length, 2)
  assert.equal(events.filter((e) => e.external).length, 3)
  assert.ok(accounts.every((a) => a.online))
  await page.getByRole('button', { name: /^Inbox/ }).click()
  await page.getByText('To studio@example.org').waitFor()
  await page.getByText('To family@example.org').waitFor()
  await capture(page, 'inboxes')
  await page.getByLabel('Filter inbox').selectOption({ label: 'family@example.org' })
  assert.equal(await page.locator('.mail').count(), 1)
  await page.getByLabel('Search requests').fill('Review')
  await page.getByLabel('Meeting length').selectOption('45')
  await page.locator('.mail').first().getByRole('button', { name: 'Review plan' }).click()
  await page.getByText('Preview reply').click()
  await press('Discard plan')
  assert.ok(Array.from(directory.identities.values()).every((i) => !i.calls.length))
  await press('family account settings')
  await toggle('Show in calendar')
  await toggle('studio · studio@example.org')
  await press('Save changes')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await press('family account settings')
  await sync()
  const studio = directory.identities.get('studio')
  assert.equal(studio.calls.length, 1)
  const [copy] = studio.calls
  assert.equal(copy.body.summary, 'Busy')
  assert.equal(copy.body.visibility, 'private')
  assert.doesNotMatch(JSON.stringify(copy.body), /Private legal meeting|family@example.org/)
  const family = directory.identities.get('family')
  family.config.fail = true
  await sync()
  const lost = await state()
  assert.equal(lost.accounts.find((a) => a.name === 'family').online, false)
  assert.equal(lost.events.length, 3)
  await page.getByText('Close', { exact: true }).click()
  await page.getByText(/family is offline/).waitFor()
  await capture(page, 'sync-offline')
  family.config.fail = false
  await press('family account settings')
  await sync()
  assert.ok((await state()).accounts.every((a) => a.online))
  assert.equal(studio.calls.length, 1)
  await toggle('Include starred or flagged mail')
  await press('Save changes')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await press('family account settings')
  await sync()
  assert.equal((await state()).messages.length, 1)
  page.once('dialog', (d) => d.accept())
  await press('Disconnect account')
  await page.getByRole('button', { name: 'Disconnect account' }).waitFor({ state: 'hidden' })
  const remaining = await state()
  assert.equal(remaining.accounts.filter((a) => a.provider !== 'local').length, 2)
  assert.equal(remaining.accounts.find((a) => a.name === 'family').provider, 'local')
  assert.equal((await state()).events.length, 2)
  await sync()
  assert.equal(studio.calls.at(-1)?.method, 'DELETE')
  assert.equal(family.calls.length, 0)
  assert.equal(directory.identities.get('advisory').calls.length, 0)
  console.log('Passed consent, isolation, two inboxes, Busy copies, recovery and disconnect')
}
