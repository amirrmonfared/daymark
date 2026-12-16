import type { Account, Snapshot } from '../../shared/calendar/schema.ts'
import { interval } from '../time.ts'
import type { Copy } from '../storage/copies.ts'
import { digest, type CalendarClient } from './provider.ts'

export interface CopyJournal {
  list(account: string): Copy[]
  operation(account: string, item: string): string
  record(account: string, copy: Copy): void
  remove(account: string, item: string): void
}
export type Range = { first: number; until: number }
export type Target = { account: Account; client: CalendarClient; copies: Copy[] }
type Desired = { day: number; title: string; start: string; end: string }

function publications(snapshot: Snapshot, account: Account, range: Range) {
  const wanted = new Map<string, Desired>()
  const sources = new Set(
    snapshot.accounts.filter((a) => a.mirrorTo.includes(account.id)).map((a) => a.id),
  )
  for (const event of snapshot.events) {
    const own = event.account === account.id && !event.external
    if (!own && !sources.has(event.account)) continue
    if (event.day < range.first || event.day >= range.until) continue
    const title = own
      ? event.link
        ? snapshot.links.find((l) => l.id === event.link)?.name || 'Booking'
        : event.title
      : 'Busy'
    wanted.set(event.id, { day: event.day, title, ...interval(event, snapshot.zone) })
  }
  return wanted
}
export async function reconcile({
  journal,
  snapshot,
  target,
  range,
}: {
  journal: CopyJournal
  snapshot: Snapshot
  target: Target
  range: Range
}) {
  const { account, client, copies } = target
  const wanted = publications(snapshot, account, range)
  const existing = new Map(copies.map((c) => [c.item, c]))
  for (const [item, value] of wanted) {
    const prior = existing.get(item)
    const fingerprint = digest(JSON.stringify(value))
    if (prior?.fingerprint === fingerprint) continue
    const operation = prior
      ? { type: 'update' as const, remote: prior.remote }
      : { type: 'create' as const, operation: journal.operation(account.id, item) }
    const remote = await client.publish({ ...operation, account: account.id, ...value })
    journal.record(account.id, { item, remote, fingerprint, day: value.day })
  }
  for (const copy of copies) {
    if (wanted.has(copy.item)) continue
    if (copy.day >= range.first) await client.remove(copy.remote)
    journal.remove(account.id, copy.item)
  }
}
