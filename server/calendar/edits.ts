import {
  entrySchema,
  type Edit,
  type Snapshot,
  type Change,
  validate,
  revision,
  Provider,
} from '../../shared/calendar/index.ts'
import { check, Problem } from '../problem.ts'
import { interval } from '../time.ts'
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
        a.provider === Provider.Local && a.online && !a.write && !a.mailGranted,
        'Use Connect for provider accounts.',
      )
    else
      for (const key of ['provider', 'write', 'online', 'mailGranted', 'issue', 'address'] as const)
        check(original[key] === a[key], 'Connection changed. Refresh first.', 409)
    check(!a.inbox || a.mailGranted, 'Connect mail first.')
    for (const to of a.mirrorTo)
      check(
        to !== a.id && s.accounts.some((b) => b.id === to && (b.provider === Provider.Local || b.write)),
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
      if (before && !changed(entrySchema.parse(before), e)) continue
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
