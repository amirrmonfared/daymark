import { DatabaseSync } from 'node:sqlite'
import { sessions } from '../server/storage/sessions.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serve } from '../server/http.ts'
import { localTime, monday } from '../shared/calendar/index.ts'

export const dir = () => mkdtempSync(join(tmpdir(), 'daymark-test-'))
export const fixture = async (t, params = {}) => {
  const options = {
    access: 'local',
    env: {},
    ownerPort: 0,
    guestPort: 0,
    dir: dir(),
    owner: 'Alex Rivera',
    zone: 'UTC',
    ...params,
  }
  let app = await serve(options)
  const stop = async () => {
    await app.close()
    rmSync(options.dir, { recursive: true, force: true })
  }
  t?.after(stop)
  const fixture = {
    newCode() {
      const db = new DatabaseSync(join(options.dir, 'daymark.sqlite'))
      try {
        return sessions(db).issue()
      } finally {
        db.close()
      }
    },
    async restart() {
      await app.close()
      app = await serve(options)
    },
    get owner() {
      return app.ownerOrigin
    },
    get guest() {
      return app.guestOrigin
    },
    stop,
    get state() {
      return request(app.ownerOrigin + '/api/state').then((r) => r.json())
    },
    edit(version, patch) {
      return request(app.ownerOrigin + '/api/edit', { version, patch, label: 'Changed', detail: '' })
    },
  }
  return fixture
}
export const headers = { 'x-daymark': '1', 'content-type': 'application/json' }
export const request = (url, input) =>
  fetch(url, { method: input === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(input) })
export const event = (opts = {}) => ({
  id: crypto.randomUUID(),
  title: 'Private review',
  day: monday(localTime('UTC').today) + 7,
  start: 600,
  duration: 60,
  kind: 'meeting',
  account: 'work',
  guests: [],
  ...opts,
})
export const link = (opts = {}) => ({
  id: crypto.randomUUID(),
  name: 'Office hours',
  account: 'work',
  length: 30,
  buffer: 15,
  from: 540,
  until: 1020,
  once: false,
  active: true,
  ...opts,
})
