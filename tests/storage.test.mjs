import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Store } from '../server/storage/store.ts'
import { dir, event } from './helpers.mjs'

test('opening a 0.1 database preserves the schedule, history and undo across pairing', (t) => {
  const path = dir()
  t.after(() => rmSync(path, { recursive: true, force: true }))
  const legacy = new DatabaseSync(join(path, 'daymark.sqlite'))
  const account = {
    id: 'work',
    name: 'Work',
    address: 'Local calendar',
    provider: 'local',
    tone: 'blue',
    show: true,
    checks: true,
    online: true,
    mirrorTo: [],
    inbox: false,
  }
  const before = {
    owner: 'Taylor',
    zone: 'America/Chicago',
    accounts: [account],
    events: [],
    messages: [],
    links: [],
    archive: [],
    focusVisible: true,
    goal: 600,
    block: 90,
  }
  const snapshot = { ...before, events: [event({ id: 'stable', title: 'Planning', day: 20600 })] }
  const history = [{ label: 'Meeting added', detail: 'Planning', at: '2026-03-16T08:30:00.000Z' }]
  legacy.exec(
    'CREATE TABLE schedule (id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL,body TEXT NOT NULL)',
  )
  legacy.prepare('INSERT INTO schedule VALUES(1,7,?)').run(JSON.stringify({ snapshot, history, before }))
  legacy.close()
  const db = new Store(path, 'Fresh owner', 'UTC')
  try {
    assert.ok(db.sessions.redeem(db.sessions.issue()))
    assert.deepEqual(db.read(), { snapshot, history, before, version: 7 })
  } finally {
    db.close()
  }
})

test('failed validation and stale connections preserve the last valid record', (t) => {
  const path = dir()
  const db = new Store(path, 'Taylor', 'UTC')
  t.after(() => {
    db.close()
    rmSync(path, { recursive: true, force: true })
  })
  const previous = db.read()
  assert.throws(() =>
    db.commit({ previous, snapshot: { ...previous.snapshot, events: [event({ duration: 0 })] } }),
  )
  assert.deepEqual(db.read(), previous)
  const valid = db.commit({ previous, snapshot: { ...previous.snapshot, goal: 300 } })
  assert.throws(
    () =>
      db.connect(
        'new',
        { address: 'test@example.org', provider: 'calendar', refresh: 'example' },
        { previous, snapshot: previous.snapshot },
      ),
    /calendar changed/,
  )
  assert.throws(() => db.credentials.token('new'))
  assert.deepEqual(db.read(), valid)
})
