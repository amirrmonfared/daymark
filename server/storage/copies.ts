import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { uid } from '../../shared/calendar/schedule.ts'

const row = z.object({ item: z.string(), remote: z.string(), fingerprint: z.string(), day: z.int() })
export type Copy = z.infer<typeof row>
export function copies(db: DatabaseSync) {
  function list(account: string) {
    return row
      .array()
      .parse(db.prepare('SELECT item,remote,fingerprint,day FROM copies WHERE account=?').all(account))
  }
  function operation(account: string, item: string) {
    db.prepare('INSERT OR IGNORE INTO pending_create VALUES(?,?,?)').run(account, item, uid())
    return z
      .uuid()
      .parse(
        db.prepare('SELECT operation FROM pending_create WHERE account=? AND item=?').get(account, item)
          ?.operation,
      )
  }
  function record(account: string, copy: Copy) {
    db.prepare('INSERT OR REPLACE INTO copies VALUES(?,?,?,?,?)').run(
      account,
      copy.item,
      copy.remote,
      copy.fingerprint,
      copy.day,
    )
    db.prepare('DELETE FROM pending_create WHERE account=? AND item=?').run(account, copy.item)
  }
  function remove(account: string, item: string) {
    db.prepare('DELETE FROM copies WHERE account=? AND item=?').run(account, item)
  }
  return { list, operation, record, remove }
}
