import { webkit, chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { cloudJourney } from './cloud-journey.mjs'
import { accountJourney, testDirectory } from './account-journey.mjs'
import { fixture, event } from './helpers.mjs'
import { localTime, monday } from '../shared/calendar/index.ts'

mkdirSync('test-results', { recursive: true })
const f = await fixture(null, { zone: 'Europe/London' })
const engine = process.env.DAYMARK_BROWSER === 'chromium' ? chromium : webkit
const browser = await engine.launch({ headless: process.env.DAYMARK_VIRTUAL_DISPLAY !== '1' })
console.log('Testing ' + engine.name())
const errors = []
let lastStep = 'launch'
async function open(url, width = 1460, height = 918) {
  const p = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
  p.setDefaultTimeout(20000)
  p.on('pageerror', (err) => errors.push([err.message, err.stack, lastStep]))
  p.on('console', (m) => {
    if (m.type() !== 'error') return
    if (m.text().includes('401') && m.location().url === url + '/api/state') return
    errors.push([m.text(), m.location().lineNumber, lastStep])
  })
  await p.goto(url)
  await p.evaluate(() => document.fonts.ready)
  return p
}
const click = (p, name) => {
  lastStep = name
  return p.getByRole('button', { name, exact: true }).click()
}
const capture = async (p, name) => {
  lastStep = name
  await p.evaluate(() => document.fonts.ready)
  if (!process.env.CI) await p.screenshot({ path: 'test-results/' + name + '.png' })
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
}
try {
  await cloudJourney(open, click, capture)
  const directory = testDirectory()
  const pairing = await fixture(null, { access: 'paired', transport: directory.transport })
  try {
    const locked = await open(pairing.owner, 1200, 820)
    await locked.getByLabel('Pairing code').waitFor()
    await capture(locked, 'pairing')
    await locked.getByLabel('Pairing code').fill(pairing.newCode())
    await click(locked, 'Open calendar')
    await click(locked, 'Add calendar account')
    for (const [name, path] of [
      ['Google Calendar', 'calendar'],
      ['Microsoft Outlook', 'outlook'],
    ]) {
      await click(locked, 'Set up ' + name)
      assert.equal(
        await locked.getByLabel('Redirect URI').inputValue(),
        pairing.owner + '/oauth/' + path,
      )
      if (path === 'calendar') await capture(locked, 'provider')
      await locked.getByLabel('Client ID').fill('client-fixture')
      await locked.getByLabel('Client secret').fill('value-for-test-only')
      await click(locked, 'Save provider')
      await locked.getByRole('button', { name: 'Connect ' + name, exact: true }).waitFor()
    }
    await accountJourney(locked, pairing.owner, directory, capture)
    await locked.goto(pairing.owner + '/oauth/outlook?error=access_denied')
    await locked.getByText(/Connection incomplete/).waitFor()
    assert.equal(locked.url(), pairing.owner + '/')
    await click(locked, 'Sign out this browser')
    await locked.getByLabel('Pairing code').waitFor()
    await locked.close()
  } finally {
    await pairing.stop()
  }
  const p = await open(f.owner)
  await p.getByText('Bring calendars together').waitFor()
  await capture(p, 'first-run')
  await click(p, 'Settings')
  await p.getByLabel('Calendar name').fill('Studio')
  await click(p, 'mint calendar color')
  await click(p, 'blue calendar color')
  await capture(p, 'accounts')
  await click(p, 'Save changes')
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal((await f.state).accounts[0].name, 'Studio')
  await click(p, 'New event')
  await p.getByLabel('Title', { exact: true }).fill('Strategy review')
  await p.getByLabel('Start', { exact: true }).fill('10:00')
  await click(p, 'Event icon')
  await capture(p, 'icons')
  await click(p, 'Google Meet')
  await click(p, '45 minutes')
  await p.getByLabel('Notes').fill('Product priorities and the next quarter')
  await capture(p, 'event-editor')
  await click(p, 'Save event')
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  await p.reload()
  await p.getByRole('button', { name: 'New event' }).waitFor()
  assert.equal((await f.state).events[0].title, 'Strategy review')
  const created = (await f.state).events[0]
  assert.equal(created.duration, 45)
  assert.equal(created.icon, 'meet')
  await click(p, 'Scheduling links')
  await capture(p, 'links-empty')
  await p.getByRole('button', { name: /Strategy session/ }).click()
  assert.equal(await p.getByRole('switch', { name: 'Single use' }).getAttribute('aria-checked'), 'true')
  await click(p, 'Back')
  await click(p, 'New link')
  await p.getByLabel('Meeting name').fill('Founder office hours')
  await capture(p, 'link-editor')
  await click(p, 'Save link')
  await p.getByText('Founder office hours', { exact: true }).waitFor()
  await capture(p, 'links')
  await click(p, 'Pause Founder office hours')
  await p.getByText('Paused', { exact: true }).waitFor()
  assert.equal((await f.state).links[0].active, false)
  await click(p, 'Resume Founder office hours')
  await p.getByText('Reusable', { exact: true }).waitFor()
  await click(p, 'Availability for Founder office hours')
  await p.getByText('Available to guests').first().waitFor()
  await capture(p, 'availability')
  await click(p, 'All links')
  const l = (await f.state).links[0]
  await click(p, 'Close')
  const g = await open(f.guest + '/book/' + l.id, 1100, 770)
  await g.locator('.slotgrid button').first().waitFor()
  await g.getByLabel('Your time zone').selectOption('America/New_York')
  await click(g, '12h')
  assert.match(await g.locator('.slotgrid button').first().innerText(), /am|pm/i)
  await g.getByLabel('Your time zone').selectOption('Europe/Berlin')
  await click(g, '24h')
  await capture(g, 'booking')
  assert.equal(await g.getByText('Strategy review').count(), 0)
  await g.locator('.slotgrid button').first().click()
  await g.getByLabel('Your name').fill('Lee Chen')
  await g.getByLabel('Email address').fill('lee@example.org')
  await capture(g, 'guest-details')
  await click(g, 'Choose another time')
  await g.locator('.slotgrid button').first().click()
  assert.equal(await g.getByLabel('Email address').inputValue(), 'lee@example.org')
  await click(g, 'Confirm booking')
  await g.getByText('You’re booked').waitFor()
  assert.equal((await f.state).events.length, 2)
  const receipt = g.waitForEvent('download')
  await click(g, 'Add to calendar')
  assert.equal((await receipt).suggestedFilename(), 'booking.ics')
  await capture(g, 'booked')
  await p.bringToFront()
  await p.reload()
  await p.getByLabel('Ask Daymark').fill('Plan my focus goal next week')
  await click(p, 'Ask')
  await p.locator('.event.pending').first().waitFor()
  assert.equal((await f.state).events.length, 2)
  const include = p.getByRole('checkbox', { name: /^Include / })
  const added = await include.count()
  assert.ok(added >= 3)
  await capture(p, 'weekly')
  await include.first().uncheck()
  assert.equal(await p.locator('.event.pending').count(), added - 1)
  await click(p, 'Apply plan')
  await p.getByText('Undo latest change').waitFor()
  assert.equal((await f.state).events.length, 2 + added - 1)
  await click(p, 'Undo latest change')
  await p.getByText('Latest change undone').waitFor()
  assert.equal((await f.state).events.length, 2)
  await p.getByLabel('Ask Daymark').fill('Reserve 75 minutes tomorrow morning for architecture work')
  await click(p, 'Ask')
  await p.locator('.event.pending').first().waitFor({ timeout: 60000 })
  await capture(p, 'proposal')
  await p.keyboard.press('Control+k')
  const box = p.getByLabel('Refine plan', { exact: true })
  assert.ok(await box.evaluate((e) => document.activeElement === e))
  await box.fill('45 minutes after 2pm on Personal')
  await box.press('Enter')
  await p
    .locator('.change')
    .getByText(/Personal · Local only/)
    .waitFor()
  await p
    .locator('.change b')
    .getByText(/14:00 – 14:45/)
    .waitFor()
  await click(p, 'Later')
  await p
    .locator('.change b')
    .getByText(/14:15 – 15:00/)
    .waitFor()
  await click(p, 'Undo refinement')
  await box.fill('at 11pm')
  await click(p, 'Update plan')
  await p.getByText(/won’t fit/).waitFor()
  await capture(p, 'no-fit')
  assert.equal(await p.getByText('Apply plan', { exact: true }).count(), 0)
  await click(p, 'Undo refinement')
  await click(p, 'Discard plan')
  assert.equal((await f.state).events.length, 2)
  await click(p, 'Focus time')
  await p.getByLabel('Planning starts').fill('10:00')
  await p.getByLabel('Planning ends').fill('09:00')
  assert.ok(await p.getByRole('button', { name: 'Save rules' }).isDisabled())
  await p.getByLabel('Planning ends').fill('17:00')
  await p.getByLabel('Buffer', { exact: true }).selectOption('15')
  await p.getByLabel('Prefer focus in').selectOption('afternoon')
  await capture(p, 'focus-rules')
  await click(p, 'Save rules')
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  await p.reload()
  assert.deepEqual((await f.state).hours, { start: 600, end: 1020, buffer: 15, preferred: 'afternoon' })
  await click(p, 'Week in review')
  await p.getByText(/left to reach/).waitFor()
  assert.equal(await p.locator('.workloadrow').count(), 7)
  await capture(p, 'workload')
  await click(p, 'Back to brief')
  await p.locator('.bestgap').click()
  await p.getByLabel('Refine plan', { exact: true }).waitFor()
  const fresh = await f.state
  assert.ok((await f.edit(fresh.version, { goal: fresh.goal + 60 })).ok)
  await p.evaluate(() => window.dispatchEvent(new Event('focus')))
  await p.getByText(/rules changed/).waitFor()
  assert.equal(await p.getByText('Apply plan', { exact: true }).count(), 0)
  await click(p, 'Discard plan')
  const m = await open(f.owner, 390, 844)
  await click(m, 'New event')
  await capture(m, 'mobile-event')
  await click(m, 'Cancel')
  await click(m, 'Open sidebar')
  await click(m, 'Add calendar account')
  await m.getByText('Connect a calendar').waitFor()
  await capture(m, 'mobile-settings')
  await click(m, 'My profile')
  await m.getByLabel('Your name on scheduling links').waitFor()
  await capture(m, 'mobile-profile')
  await m.keyboard.press('Escape')
  await m.reload()
  await click(m, 'Open assistant')
  await m.getByLabel('Ask Daymark').waitFor()
  await capture(m, 'mobile')
  await m.locator('.bestgap').click()
  await capture(m, 'mobile-review')
  await click(m, 'Compare on calendar')
  await m.locator('.event.pending').first().waitFor()
  await click(m, 'Open assistant')
  await click(m, 'Discard plan')
  await click(m, 'Close assistant')
  await click(m, 'Open sidebar')
  await click(m, 'Scheduling links')
  await capture(m, 'mobile-links')
  await click(m, 'New link')
  await capture(m, 'mobile-link-editor')
  await m.keyboard.press('Escape')
  const mg = await open(f.guest + '/book/' + l.id, 375, 812)
  await mg.locator('.slotgrid button').first().waitFor()
  await capture(mg, 'mobile-guest')
  await p.bringToFront()
  await click(p, 'Use dark theme')
  await click(p, 'New event')
  await capture(p, 'dark-event')
  await click(p, 'Cancel')
  await click(p, 'Focus time')
  await capture(p, 'dark-focus')
  await click(p, 'Close')
  await click(p, 'Use light theme')
  assert.deepEqual(errors, [])
  console.log('Passed desktop, mobile, planner, persistence and guest booking flows')
  if (process.env.DAYMARK_SCREENSHOTS) {
    const state = await f.state
    const accounts = [
      ...state.accounts,
      { ...state.accounts[0], id: 'advisory', name: 'Advisory', tone: 'mint' },
    ]
    const start = monday(localTime('UTC').today) + 7
    const entries = [
      [0, 540, 60, 'Team planning', 'meeting', 'meet', ['Nora', 'Ari', 'Eli']],
      [0, 630, 120, 'Product strategy', 'focus'],
      [0, 780, 60, 'Lunch with Jo', 'personal'],
      [0, 900, 60, 'Partner review', 'meeting', 'zoom', ['Jo', 'Max']],
      [1, 510, 90, 'Deep work', 'focus'],
      [1, 630, 60, 'Hiring sync', 'meeting', 'teams', ['Mila', 'Luca']],
      [1, 750, 90, 'Customer interviews', 'meeting', 'meet', ['Mia', 'Mel']],
      [1, 900, 90, 'Board prep', 'focus'],
      [2, 540, 60, 'Design critique', 'meeting', 'figma', ['Jo', 'Una', 'Lee']],
      [2, 630, 90, 'Focus time', 'focus'],
      [2, 780, 60, 'Lunch', 'personal'],
      [2, 900, 60, 'Revenue forecast', 'meeting', 'meet', ['Ian', 'Tao']],
      [3, 510, 60, 'Pilates', 'personal'],
      [3, 600, 90, 'Roadmap', 'meeting', 'linear', ['Rae', 'Anya']],
      [3, 750, 120, 'Investor update', 'focus'],
      [3, 930, 60, '1:1 with Jules', 'meeting', 'zoom', ['Jules']],
      [4, 540, 90, 'Focus time', 'focus'],
      [4, 660, 60, 'All hands', 'meeting', 'meet', ['Lara', 'Max', 'Pat']],
      [4, 810, 60, 'Weekly notes', 'task', 'notion'],
      [4, 900, 60, 'Family time', 'personal'],
    ]
    const events = entries.map(([i, startTime, duration, title, kind, icon, guests = []]) =>
      event({
        day: start + i,
        start: startTime,
        duration,
        title,
        kind,
        guests,
        icon,
        account:
          kind === 'personal'
            ? 'home'
            : ['Partner review', 'Customer interviews', 'Revenue forecast', '1:1 with Jules'].includes(
                  title,
                )
              ? 'advisory'
              : 'work',
      }),
    )
    assert.ok(
      (
        await f.edit(state.version, {
          events,
          accounts,
          hours: { start: 510, end: 1080, buffer: 0, preferred: 'any' },
          goal: 600,
        })
      ).ok,
    )
    await p.reload()
    await p.getByLabel('Calendar view').selectOption('Week')
    await p.getByRole('button', { name: 'Next period', exact: true }).focus()
    await p.keyboard.press('Enter')
    await p.mouse.move(0, 0)
    await p.locator('[data-id="' + events[8].id + '"]').waitFor()
    await capture(p, 'week')
    await click(p, 'Use dark theme')
    await capture(p, 'dark')
    await click(p, 'Use light theme')
    await click(p, 'Week in review')
    await capture(p, 'week-insights')
    await click(p, 'Back to brief')
    await p
      .locator('[data-id="' + events[8].id + '"]')
      .first()
      .click()
    await p.getByText('Plan 30 minutes of prep').waitFor()
    await capture(p, 'meeting')
    await click(p, 'Plan 30 minutes of prep')
    await capture(p, 'prep')
    await click(p, 'Discard plan')
    assert.deepEqual(errors, [])
  }
} catch (err) {
  for (const [i, c] of browser.contexts().entries())
    await c.pages()[0]?.screenshot({ path: 'test-results/error-' + i + '.png' })
  console.error(errors)
  throw err
} finally {
  await browser.close()
  await f.stop()
}
