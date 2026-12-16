import {
  Limits,
  Provider,
  EventKind,
  localTime,
  type Snapshot,
  type Entry,
  type Account,
  type Message,
  type State,
} from '../../shared/calendar/index.ts'
import { check, Problem } from '../problem.ts'
import { instant, split } from '../time.ts'
import { digest, type MailPreview, type CalendarClient } from './provider.ts'
import { reconcile, type CopyJournal, type Range, type Target } from './mirroring.ts'

interface SyncStore {
  read(): State
  refreshed(previous: State, snapshot: Snapshot): State
  copies: CopyJournal
}
type Dependencies = {
  store: SyncStore
  open: (account: Account) => Promise<CalendarClient>
  now?: () => Date
}
async function calendarEntries(target: Target, zone: string, range: Range) {
  const { account, client, copies } = target
  const managed = new Set(copies.map((c) => c.remote))
  const items = await client.events({
    zone,
    from: instant(zone, range.first, 0),
    until: instant(zone, range.until, 0),
  })
  const entries = new Map<string, Entry>()
  for (const item of items) {
    if (managed.has(item.id) || item.owner === account.id) continue
    for (const time of split(item.start, item.end, zone)) {
      if (time.day < range.first || time.day >= range.until) continue
      const id = 'remote_' + digest(account.id + '|' + item.id + '|' + time.day)
      entries.set(id, {
        ...time,
        id,
        title: item.title.trim().slice(0, 200) || 'Busy',
        kind: EventKind.Meeting,
        account: account.id,
        guests: [],
        external: true,
        pinned: true,
        icon: account.provider,
      })
      check(entries.size <= Limits.events, 'Calendar is too large.')
    }
  }
  return [...entries.values()]
}
function requestFrom(mail: MailPreview, via: string, day: number): Message {
  return { ...mail, id: digest(via + mail.id), via, day, start: 840, duration: 30, title: mail.subject }
}
async function replaceInbox(snapshot: Snapshot, target: Target, day: number) {
  const { account, client } = target
  snapshot.messages = snapshot.messages.filter((m) => m.via !== account.id)
  if (!account.inbox || !account.mailGranted) return
  try {
    const previews = await client.inbox()
    snapshot.messages.push(...previews.map((m) => requestFrom(m, account.id, day)))
  } catch {
    account.issue = 'Mail sync failed. Check mail permissions.'
  }
}
async function refreshAccount(snapshot: Snapshot, target: Target, range: Range, at: Date) {
  const { account } = target
  const entries = await calendarEntries(target, snapshot.zone, range)
  const keep = snapshot.events.filter((e) => e.account !== account.id || !e.external)
  check(keep.length + entries.length <= Limits.events, 'Calendar is too large.')
  snapshot.events = keep.concat(entries)
  account.online = true
  account.issue = undefined
  account.synced = at.toISOString()
  await replaceInbox(snapshot, target, localTime(snapshot.zone, at).today)
}
export async function sync({ store, open, now = () => new Date() }: Dependencies) {
  const previous = store.read()
  const snapshot = structuredClone(previous.snapshot)
  const sources = snapshot.accounts.filter((a) => a.provider !== Provider.Local)
  if (!sources.length) return previous
  const at = now()
  const { today } = localTime(snapshot.zone, at)
  const range = { first: today - Limits.windowPastDays, until: today + Limits.windowFutureDays + 1 }
  const targets: Target[] = []
  for (const account of sources) {
    try {
      const target = { account, client: await open(account), copies: store.copies.list(account.id) }
      await refreshAccount(snapshot, target, range, at)
      if (account.write) targets.push(target)
    } catch (error) {
      account.online = false
      account.issue = error instanceof Problem ? error.message : 'Sync failed. Retry or reconnect.'
    }
  }
  if (sources.every((a) => a.online)) {
    for (const target of targets) {
      try {
        await reconcile({ journal: store.copies, snapshot, target, range })
      } catch {
        target.account.online = false
        target.account.issue = 'Could not publish calendar changes. Retry or check write access.'
      }
    }
  }
  const positions = new Map(previous.snapshot.events.map((e, i) => [e.id, i]))
  snapshot.events.sort((l, r) => (positions.get(l.id) ?? Infinity) - (positions.get(r.id) ?? Infinity))
  return store.refreshed(previous, snapshot)
}
