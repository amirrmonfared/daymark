import {
  type Entry,
  type State,
  type Snapshot,
  Limits,
  Provider,
  type Edit,
} from '../../shared/calendar/index.ts'
import { check } from '../problem.ts'
import { edited } from './edits.ts'

export type Commit = {
  previous: State
  snapshot: Snapshot
  label?: string
  detail?: string
  undoable?: boolean
}

interface ScheduleWriter {
  read(): State
  commit(change: Commit): State
  disconnect(id: string, change: Commit): State
}

export function commands(store: ScheduleWriter) {
  function current(version: number) {
    const state = store.read()
    check(state.version === version, 'The calendar changed. Review the latest schedule.', 409)
    return state
  }
  function edit(input: Edit) {
    const previous = current(input.version)
    const snapshot = edited(previous.snapshot, input)
    return store.commit({ previous, snapshot, label: input.label, detail: input.detail, undoable: true })
  }
  function undo(version: number) {
    const previous = current(version)
    check(previous.before, 'No longer safe to undo. Review your calendar.', 409)
    return store.commit({
      previous,
      snapshot: previous.before,
      label: 'Reverted last edit',
      detail: previous.history[0]?.label,
    })
  }
  function append(entries: Entry[], version: number) {
    const previous = current(version)
    const { events } = previous.snapshot
    const existing = new Set(events.map((e) => e.id))
    const added = entries.filter((e) => !existing.has(e.id) && existing.add(e.id))
    check(added.length, 'No new events found in this file.')
    check(added.length + events.length <= Limits.events, 'Calendar is too large.')
    return store.commit({
      previous,
      snapshot: { ...previous.snapshot, events: events.concat(added) },
      label: 'Imported calendar',
      detail: added.length + ' new entries',
      undoable: true,
    })
  }
  function disconnect(id: string, version: number) {
    const previous = current(version)
    const s = previous.snapshot
    check(
      s.accounts.some((a) => a.id === id && a.provider !== Provider.Local),
      'Choose a connected account.',
    )
    const accounts = s.accounts.map((a) =>
      a.id === id
        ? {
            ...a,
            provider: Provider.Local,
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
    return store.disconnect(id, {
      previous,
      label: 'Account disconnected',
      detail: 'Kept local events and paused its links.',
      snapshot: {
        ...s,
        accounts,
        events: s.events.filter((e) => !(e.account === id && e.external)),
        messages: s.messages.filter((m) => m.via !== id),
        links: s.links.map((l) => (l.account === id ? { ...l, active: false } : l)),
      },
    })
  }
  return { edit, undo, append, disconnect }
}
