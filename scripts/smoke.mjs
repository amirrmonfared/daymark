import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const { name } = JSON.parse(readFileSync('release/build.json', 'utf8'))
const dir = mkdtempSync(join(tmpdir(), 'daymark-release-'))
const root = process.cwd()
const data = join(dir, 'private')
const headers = { 'x-daymark': '1', 'content-type': 'application/json' }
const cli = (...args) =>
  execFileSync(process.execPath, ['server/auth/pair.ts', ...args], {
    env: { DAYMARK_DATA_DIR: data },
    encoding: 'utf8',
  }).trim()
try {
  execFileSync('tar', ['-xzf', join(root, 'release', name), '-C', dir])
  process.chdir(dir)
  execFileSync('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], {
    stdio: 'inherit',
  })
  const { serve } = await import(pathToFileURL(join(dir, 'server/http.ts')).href)
  const app = await serve({ dir: data, owner: 'Test', zone: 'UTC', ownerPort: 0, guestPort: 0, env: {} })
  try {
    const owner = app.ownerOrigin
    assert.ok((await fetch(owner)).ok)
    assert.ok((await fetch(owner + '/app.js')).ok)
    assert.equal((await fetch(app.guestOrigin + '/api/state', { headers })).status, 404)
    const state = (cookie = '') => fetch(owner + '/api/state', { headers: { ...headers, cookie } })
    assert.equal((await state()).status, 401)
    const code = cli().split('\n').at(-1)
    const response = await fetch(owner + '/api/pair', {
      method: 'POST',
      headers,
      body: JSON.stringify({ code }),
    })
    assert.equal(response.status, 200)
    const cookie = response.headers.get('set-cookie').split(';')[0]
    const calendar = await (await state(cookie)).json()
    assert.equal(calendar.owner, 'Test')
    assert.equal(calendar.accounts.length, 2)
    cli('--revoke')
    assert.equal((await state(cookie)).status, 401)
  } finally {
    await app.close()
  }
  console.log('Clean install, static assets, pairing, calendar, guest isolation and revocation passed')
} finally {
  process.chdir(root)
  rmSync(dir, { recursive: true, force: true })
}
