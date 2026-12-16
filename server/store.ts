import { DatabaseSync } from 'node:sqlite'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import {
  initial,
  type Snapshot,
  type Receipt,
  type Entry,
  type Account,
  validate,
  revision,
  type Change,
} from '../src/model.ts'
import { interval } from './time.ts'

export class Problem extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
export function check(ok: unknown, reason: string, status = 400): asserts ok {
  if (!ok) throw new Problem(reason, status)
}
const name = z.string().trim().min(1).max(200)
const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)
const minute = z.int().min(0).max(1440)
const account = z.object({
  id,
  name,
  address: z.string().max(320),
  provider: z.enum(['local', 'calendar', 'outlook']),
  tone: z.enum(['blue', 'mint', 'peach', 'sand', 'rose']),
  show: z.boolean(),
  checks: z.boolean(),
  online: z.boolean(),
  mirrorTo: z.array(id).max(40),
  inbox: z.boolean(),
  write: z.boolean().optional(),
  mailGranted: z.boolean().optional(),
  synced: z.string().optional(),
  issue: z.string().optional(),
})
const event = z.object({
  id,
  title: name,
  day: z.int().min(-25571).max(109570),
  start: minute,
  duration: z.int().min(1).max(1440),
  account: id,
  kind: z.enum(['focus', 'personal', 'meeting', 'task']),
  guests: z.array(z.string().max(520)).max(100),
  icon: z
    .enum([
      'calendar',
      'gmail',
      'outlook',
      'local',
      'meet',
      'teams',
      'zoom',
      'figma',
      'linear',
      'notion',
      'slack',
    ])
    .optional(),
  pinned: z.boolean().optional(),
  note: z.string().max(5000).optional(),
  place: z.string().max(300).optional(),
  link: id.optional(),
  external: z.boolean().optional(),
})
const link = z.object({
  id: z.uuid(),
  name,
  account: id,
  length: z.int().min(15).max(540),
  buffer: z.int().min(0).max(180),
  from: minute,
  until: minute,
  once: z.boolean(),
  active: z.boolean(),
})
const patch = z
  .strictObject({
    owner: name.max(60),
    accounts: z.array(account).min(1).max(40),
    events: z.array(event).max(30000),
    links: z.array(link).max(100),
    goal: z.int().min(60).max(1200),
    block: z.int().min(15).max(360),
    focusVisible: z.boolean(),
    archive: z.array(z.string().max(256)).max(4000),
  })
  .partial()
export const editInput = z.object({
  version: z.int(),
  label: name,
  detail: z.string().max(10000),
  patch,
})
type Edit = z.infer<typeof editInput>
export type State = { snapshot: Snapshot; history: Receipt[]; before?: Snapshot; version: number }
function unique(list: { id: string }[]) {
  check(new Set(list.map((x) => x.id)).size === list.length, 'Duplicate identifier')
}
function changed(a: unknown, b: unknown) {
  return JSON.stringify(a) !== JSON.stringify(b)
}
function calendarSettings(old: Snapshot, s: Snapshot) {
  unique(s.accounts)
  unique(s.events)
  unique(s.links)
  for (const a of old.accounts)
    check(
      s.accounts.some((x) => x.id === a.id),
      'Use disconnect for connected calendars.',
    )
  for (const a of s.accounts) {
    const original = old.accounts.find((x) => x.id === a.id)
    if (!original)
      check(
        a.provider === 'local' && a.online && !a.write && !a.mailGranted,
        'Use Connect for provider accounts.',
      )
    else
      for (const key of ['provider', 'write', 'online', 'mailGranted', 'issue', 'address'] as const)
        check(original[key] === a[key], 'Connection changed. Refresh first.', 409)
    check(!a.inbox || a.mailGranted, 'Connect mail first.')
    for (const to of a.mirrorTo)
      check(
        to !== a.id && s.accounts.some((b) => b.id === to && (b.provider === 'local' || b.write)),
        'Select a writable destination.',
      )
  }
  const has = (id: string) => s.accounts.some((a) => a.id === id)
  for (const l of s.links) {
    check(
      has(l.account) && Math.ceil(l.from / 30) * 30 + l.length <= l.until,
      'Invalid booking window or account.',
    )
  }
  for (const e of s.events) check(has(e.account), 'Unknown calendar.')
}
export function edited(s: Snapshot, request: Edit): Snapshot {
  const next = { ...s, ...request.patch }
  if (request.patch.accounts)
    next.accounts = next.accounts.map((a) => ({
      ...a,
      synced: s.accounts.find((x) => x.id === a.id)?.synced,
    }))
  calendarSettings(s, next)
  const updates: Change[] = []
  if (request.patch.events) {
    const prior = new Map(s.events.map((e) => [e.id, e]))
    for (const e of next.events) {
      const before = prior.get(e.id)
      prior.delete(e.id)
      if (before && !changed(event.parse(before), e)) continue
      check(!e.external && !before?.external, 'Edit synced items at the source.')
      if (before?.pinned)
        check(
          before.start === e.start && before.duration === e.duration && before.day === e.day,
          'Unpin before moving.',
        )
      check(e.link === before?.link, 'Only a guest booking can set the booking link.')
      try {
        interval(e, next.zone)
      } catch {
        throw new Problem('Pick a time outside the daylight-saving transition.')
      }
      updates.push({ before, after: e })
    }
    for (const before of prior.values()) {
      check(!before.external, 'Edit synced items at the source.')
      updates.push({ before })
    }
    const error = validate(
      { ...next, events: s.events },
      updates,
      revision({ ...next, events: s.events }),
    )
    check(!error, error, 409)
  }
  return next
}

export type Credential = { refresh: string; provider: Account['provider']; address: string }
export class Store {
  db: DatabaseSync
  private key: Buffer
  constructor(dir: string, owner: string, zone: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(join(dir, 'daymark.sqlite'))
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS schedule (id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL,body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS connections (account TEXT PRIMARY KEY, encrypted BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS copies (account TEXT NOT NULL, item TEXT NOT NULL, remote TEXT NOT NULL, fingerprint TEXT NOT NULL, day INTEGER NOT NULL, PRIMARY KEY(account,item));
      CREATE TABLE IF NOT EXISTS pending_create (account TEXT NOT NULL, item TEXT NOT NULL, operation TEXT NOT NULL, PRIMARY KEY(account,item));`)
    this.db
      .prepare('INSERT OR IGNORE INTO schedule VALUES(1,1,?)')
      .run(JSON.stringify({ snapshot: initial(owner, zone), history: [] }))
    const path = join(dir, 'connections.key')
    if (!existsSync(path)) {
      check(
        !this.db.prepare('SELECT 1 FROM connections LIMIT 1').get(),
        'Restore the connection key before starting.',
      )
      writeFileSync(path, randomBytes(32), { mode: 0o600, flag: 'wx' })
    }
    this.key = readFileSync(path)
  }
  read(): State {
    const row = this.db.prepare('SELECT version,body FROM schedule WHERE id=1').get()!
    return { ...JSON.parse(String(row.body)), version: row.version }
  }
  write(prev: State, snapshot: Snapshot, label?: string, detail = '', undoable = true) {
    const history = label
      ? [{ label, detail, at: new Date().toISOString() }, ...prev.history].slice(0, 30)
      : prev.history
    const body = JSON.stringify({ snapshot, history, before: undoable ? prev.snapshot : undefined })
    const update = this.db
      .prepare('UPDATE schedule SET version=version+1,body=? WHERE id=1 AND version=?')
      .run(body, prev.version)
    check(update.changes, 'The calendar changed. Refresh and retry.', 409)
    return this.read()
  }
  // A poll that only updates freshness must not invalidate an open editor or its undo.
  refreshed(prev: State, snapshot: Snapshot) {
    const comparison = (s: Snapshot) =>
      JSON.stringify(s, (key, value) => (key === 'synced' ? undefined : value))
    if (comparison(prev.snapshot) !== comparison(snapshot))
      return this.write(prev, snapshot, undefined, '', false)
    const update = this.db
      .prepare('UPDATE schedule SET body=? WHERE id=1 AND version=?')
      .run(JSON.stringify({ snapshot, history: prev.history, before: prev.before }), prev.version)
    check(update.changes, 'Calendar changed. Retry the sync.', 409)
    return this.read()
  }
  edit(body: unknown) {
    const parsed = editInput.parse(body)
    const prev = this.read()
    check(prev.version === parsed.version, 'The calendar changed. Review the latest schedule.', 409)
    const next = edited(prev.snapshot, parsed)
    return this.write(prev, next, parsed.label, parsed.detail)
  }
  undo(version: number) {
    const p = this.read()
    check(p.before && p.version === version, 'No longer safe to undo. Review your calendar.', 409)
    return this.write(p, p.before, 'Reverted last edit', p.history[0]?.label, false)
  }
  token(account: string): Credential {
    const row = this.db.prepare('SELECT encrypted FROM connections WHERE account=?').get(account)
    check(row, 'Reconnect your account.')
    const raw = Buffer.from(row.encrypted as Uint8Array)
    const cipher = createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, 12))
    cipher.setAAD(Buffer.from(account))
    cipher.setAuthTag(raw.subarray(12, 28))
    return JSON.parse(Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString())
  }
  setToken(account: string, value: Credential) {
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.key, nonce)
    cipher.setAAD(Buffer.from(account))
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()])
    this.db
      .prepare('INSERT OR REPLACE INTO connections VALUES (?,?)')
      .run(account, Buffer.concat([nonce, cipher.getAuthTag(), encrypted]))
  }
  remove(id: string, version: number) {
    const p = this.read()
    const s = p.snapshot
    check(p.version === version, 'Calendar changed. Refresh first.', 409)
    check(
      s.accounts.some((a) => a.id === id && a.provider !== 'local'),
      'Choose a connected account.',
    )
    const accounts = s.accounts.map((a) =>
      a.id === id
        ? {
            ...a,
            provider: 'local' as const,
            address: 'Local calendar',
            inbox: false,
            mailGranted: false,
            online: true,
            issue: undefined,
            write: false,
            synced: undefined,
            mirrorTo: [],
          }
        : a,
    )
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare('DELETE FROM connections WHERE account=?').run(id)
      this.db.prepare('DELETE FROM copies WHERE account=?').run(id)
      this.db.prepare('DELETE FROM pending_create WHERE account=?').run(id)
      const updated = this.write(
        p,
        {
          ...s,
          accounts,
          events: s.events.filter((e) => !(e.account === id && e.external)),
          messages: s.messages.filter((m) => m.via !== id),
          links: s.links.map((l) => (l.account === id ? { ...l, active: false } : l)),
        },
        'Account disconnected',
        'Kept local events and paused its links.',
        false,
      )
      this.db.exec('COMMIT')
      return updated
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
  append(events: Entry[], version: number) {
    const p = this.read()
    check(p.version === version, 'Calendar changed. Retry the import.', 409)
    const existing = new Set(p.snapshot.events.map((e) => e.id))
    const added = events.filter((e) => !existing.has(e.id) && existing.add(e.id))
    check(added.length, 'No new events found in this file.')
    check(added.length + p.snapshot.events.length <= 30000, 'Calendar is too large.')
    const next = { ...p.snapshot, events: p.snapshot.events.concat(added) }
    return this.write(p, next, 'Imported calendar', added.length + ' new entries')
  }
}
