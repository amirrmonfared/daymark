import { createHash } from 'node:crypto'
import {
  bookable,
  localTime,
  uid,
  when,
  unavailable,
  EventKind,
  Limits,
  Provider,
  type Snapshot,
  type Entry,
  type LinkSpec,
  type State,
} from '../../shared/calendar/index.ts'
import type { BookingInput, BookingPage } from '../../shared/contracts.ts'
import type { Commit } from './commands.ts'
import { instant } from '../time.ts'
import { check } from '../problem.ts'

interface BookingStore {
  read(): State
  commit(change: Commit): State
}
const maxAge = 90_000
function activeLink(snapshot: Snapshot, id: string) {
  const link = snapshot.links.find((l) => l.id === id)
  check(
    link?.active && !(link.once && snapshot.events.some((e) => e.link === id)),
    'This link is no longer available.',
    404,
  )
  return link
}
function availability(snapshot: Snapshot, link: LinkSpec, now: Date) {
  check(!unavailable(snapshot, link.account), 'Scheduling is temporarily unavailable.', 503)
  const at = localTime(snapshot.zone, now)
  const times = new Map<string, { day: number; start: number }>()
  for (let day = at.today; day < at.today + Limits.bookingDays; day++) {
    for (const start of bookable(snapshot, link, day, at)) {
      try {
        instant(snapshot.zone, day, start + link.length)
        times.set(instant(snapshot.zone, day, start), { day, start })
      } catch (error) {
        if (!(error instanceof RangeError)) throw error
      }
    }
  }
  const rules = createHash('sha256')
    .update(JSON.stringify([snapshot.owner, link, snapshot.zone]))
    .digest('hex')
  const info: BookingPage = {
    owner: snapshot.owner,
    title: link.name,
    length: link.length,
    zone: snapshot.zone,
    rules,
    slots: [...times.keys()],
  }
  return { times, info }
}
type Options = {
  store: BookingStore
  refresh: () => Promise<State>
  afterChange: () => void
  clock?: () => Date
}
export function bookings({ store, refresh, afterChange, clock = () => new Date() }: Options) {
  return async function handle(id: string, input?: BookingInput) {
    const { snapshot } = store.read()
    activeLink(snapshot, id)
    const expired = snapshot.accounts.some(
      (a) =>
        a.provider !== Provider.Local &&
        (input || !a.online || !a.synced || clock().valueOf() - Date.parse(a.synced) > maxAge),
    )
    if (expired) await refresh()
    const previous = store.read()
    const current = previous.snapshot
    const link = activeLink(current, id)
    const { info, times } = availability(current, link, clock())
    if (!input) return info
    const time = times.get(input.start)
    check(
      time && info.rules === input.rules,
      'This time or link changed. Refresh and choose again.',
      409,
    )
    check(current.events.length < Limits.events, 'Scheduling is temporarily unavailable.', 503)
    const entry: Entry = {
      ...time,
      id: uid(),
      title: (link.name + ' · ' + input.name).slice(0, 200),
      account: link.account,
      duration: link.length,
      guests: [input.name + ' (' + input.email + ')'],
      kind: EventKind.Meeting,
      link: id,
      pinned: true,
    }
    const links = current.links.map((l) => (l.id === id && l.once ? { ...l, active: false } : l))
    store.commit({
      previous,
      snapshot: { ...current, events: current.events.concat(entry), links },
      label: 'Booking received',
      detail: entry.title + ' · ' + when(entry),
    })
    afterChange()
    return { id: entry.id }
  }
}
