import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { RemoteProvider } from '../../shared/calendar/schema.ts'
import { check } from '../problem.ts'

const grant = z.object({
  refresh: z.string().min(1),
  provider: z.enum(RemoteProvider),
  address: z.email(),
})
export type Credential = z.infer<typeof grant>
const client = z.object({ clientId: z.string().min(1), clientSecret: z.string().min(1) })
export type ClientCredentials = z.infer<typeof client>

export function vault(db: DatabaseSync, dir: string) {
  const keyPath = join(dir, 'connections.key')
  if (!existsSync(keyPath)) {
    check(
      !db.prepare('SELECT 1 FROM connections LIMIT 1').get() &&
        !db.prepare('SELECT 1 FROM oauth_apps LIMIT 1').get(),
      'Restore the connection key before starting.',
    )
    writeFileSync(keyPath, randomBytes(32), { mode: 0o600, flag: 'wx' })
  }
  const key = readFileSync(keyPath)
  check(key.length === 32, 'Invalid connection key.')
  function encrypt(context: string, value: unknown) {
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    cipher.setAAD(Buffer.from(context))
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()])
    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted])
  }
  function decrypt(context: string, bytes: unknown): unknown {
    check(bytes instanceof Uint8Array, 'Reconnect the account.')
    const raw = Buffer.from(bytes)
    const cipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
    cipher.setAAD(Buffer.from(context))
    cipher.setAuthTag(raw.subarray(12, 28))
    return JSON.parse(Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString())
  }
  function token(id: string) {
    const row = db.prepare('SELECT encrypted FROM connections WHERE account=?').get(id)
    return grant.parse(decrypt(id, row?.encrypted))
  }
  function setToken(id: string, value: Credential) {
    db.prepare('INSERT OR REPLACE INTO connections VALUES (?,?)').run(
      id,
      encrypt(id, grant.parse(value)),
    )
  }
  function application(provider: RemoteProvider) {
    const row = db.prepare('SELECT encrypted FROM oauth_apps WHERE provider=?').get(provider)
    return row ? client.parse(decrypt('oauth:' + provider, row.encrypted)) : undefined
  }
  function saveApplication(provider: RemoteProvider, value: ClientCredentials) {
    db.prepare('INSERT OR REPLACE INTO oauth_apps VALUES (?,?)').run(
      provider,
      encrypt('oauth:' + provider, client.parse(value)),
    )
  }
  function forgetApplication(provider: RemoteProvider) {
    db.prepare('DELETE FROM oauth_apps WHERE provider=?').run(provider)
  }
  return { token, setToken, application, saveApplication, forgetApplication }
}
