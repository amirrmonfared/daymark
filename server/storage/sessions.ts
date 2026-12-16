import { randomBytes, createHash } from 'node:crypto'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const codeLifetime = 5 * 60 * 1000
export const sessionSeconds = 30 * 24 * 60 * 60
const digest = (token: string) => createHash('sha256').update(token).digest('hex')

export function sessions(db: DatabaseSync, now = Date.now) {
  db.exec(`CREATE TABLE IF NOT EXISTS pairing (id INTEGER PRIMARY KEY CHECK(id=1),digest TEXT NOT NULL, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);`)
  function issue() {
    const code = randomBytes(12).toString('base64url')
    db.prepare('INSERT OR REPLACE INTO pairing VALUES (1,?,?)').run(digest(code), now() + codeLifetime)
    return code
  }
  function redeem(code: string) {
    const valid = db
      .prepare('DELETE FROM pairing WHERE id=1 AND digest=? AND expires>?')
      .run(digest(code), now())
    if (!valid.changes) return undefined
    const token = randomBytes(32).toString('base64url')
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(now())
    db.prepare('INSERT INTO sessions VALUES (?,?)').run(digest(token), now() + sessionSeconds * 1000)
    return token
  }
  function identify(token: string) {
    const id = digest(token)
    return db.prepare('SELECT 1 FROM sessions WHERE digest=? AND expires>?').get(id, now())
      ? id
      : undefined
  }
  function revoke(id: string) {
    db.prepare('DELETE FROM sessions WHERE digest=?').run(id)
  }
  function revokeAll() {
    db.exec('DELETE FROM sessions;DELETE FROM pairing;')
  }
  return { issue, redeem, identify, revoke, revokeAll }
}

export function managePairing(dir: string, revoke: boolean) {
  const file = join(dir, 'daymark.sqlite')
  if (!existsSync(file)) throw new Error('Start Daymark before pairing a browser.')
  const db = new DatabaseSync(file, { timeout: 5000 })
  try {
    const access = sessions(db)
    if (revoke) {
      access.revokeAll()
      return
    }
    return access.issue()
  } finally {
    db.close()
  }
}
