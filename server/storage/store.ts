import { sessions } from './sessions.ts'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  initial,
  storedSchedule,
  type Snapshot,
  type State,
  Limits,
} from '../../shared/calendar/index.ts'
import type { Commit } from '../calendar/commands.ts'
import { vault, type Credential } from './vault.ts'
import { copies } from './copies.ts'
import { check } from '../problem.ts'

export class Store {
  readonly #db: DatabaseSync
  readonly sessions: ReturnType<typeof sessions>
  readonly credentials: ReturnType<typeof vault>
  readonly copies: ReturnType<typeof copies>
  constructor(dir: string, owner: string, zone: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    this.#db = new DatabaseSync(join(dir, 'daymark.sqlite'))
    this.#db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS oauth_apps (provider TEXT PRIMARY KEY, encrypted BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS schedule (id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL,body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS connections (account TEXT PRIMARY KEY, encrypted BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS copies (account TEXT NOT NULL, item TEXT NOT NULL, remote TEXT NOT NULL, fingerprint TEXT NOT NULL, day INTEGER NOT NULL, PRIMARY KEY(account,item));
      CREATE TABLE IF NOT EXISTS pending_create (account TEXT NOT NULL, item TEXT NOT NULL, operation TEXT NOT NULL, PRIMARY KEY(account,item));`)
    this.#db
      .prepare('INSERT OR IGNORE INTO schedule VALUES(1,1,?)')
      .run(JSON.stringify({ snapshot: initial(owner, zone), history: [] }))

    this.sessions = sessions(this.#db)
    this.credentials = vault(this.#db, dir)
    this.copies = copies(this.#db)
  }
  close() {
    this.#db.close()
  }
  private transaction(change: () => State) {
    this.#db.exec('BEGIN IMMEDIATE')
    try {
      const next = change()
      this.#db.exec('COMMIT')
      return next
    } catch (error) {
      this.#db.exec('ROLLBACK')
      throw error
    }
  }
  connect(id: string, credential: Credential, change: Commit) {
    return this.transaction(() => {
      this.credentials.setToken(id, credential)
      return this.commit(change)
    })
  }
  disconnect(id: string, change: Commit) {
    return this.transaction(() => {
      this.#db.prepare('DELETE FROM connections WHERE account=?').run(id)
      this.#db.prepare('DELETE FROM copies WHERE account=?').run(id)
      this.#db.prepare('DELETE FROM pending_create WHERE account=?').run(id)
      return this.commit(change)
    })
  }
  read(): State {
    const row = this.#db.prepare('SELECT version,body FROM schedule WHERE id=1').get()
    if (!row) throw new Error('Missing calendar record.')
    return { ...storedSchedule.parse(JSON.parse(String(row.body))), version: Number(row.version) }
  }
  commit({ previous: prev, snapshot, label, detail = '', undoable = false }: Commit) {
    const history = label
      ? [{ label, detail, at: new Date().toISOString() }, ...prev.history].slice(0, Limits.history)
      : prev.history
    const record = storedSchedule.parse({
      snapshot,
      history,
      ...(undoable ? { before: prev.snapshot } : {}),
    })
    const update = this.#db
      .prepare('UPDATE schedule SET version=version+1,body=? WHERE id=1 AND version=?')
      .run(JSON.stringify(record), prev.version)
    check(update.changes, 'The calendar changed. Refresh and retry.', 409)
    return { ...record, version: prev.version + 1 }
  }
  refreshed(prev: State, snapshot: Snapshot) {
    const comparison = (s: Snapshot) =>
      JSON.stringify(s, (key, value) => (key === 'synced' ? undefined : value))
    if (comparison(prev.snapshot) !== comparison(snapshot))
      return this.commit({ previous: prev, snapshot })
    const record = storedSchedule.parse({
      snapshot,
      history: prev.history,
      ...(prev.before ? { before: prev.before } : {}),
    })
    const update = this.#db
      .prepare('UPDATE schedule SET body=? WHERE id=1 AND version=?')
      .run(JSON.stringify(record), prev.version)
    check(update.changes, 'Calendar changed. Retry the sync.', 409)
    return { ...record, version: prev.version }
  }
}
