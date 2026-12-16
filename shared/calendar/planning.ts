import { type Entry, type Snapshot, type Message, type LinkSpec, EventKind } from './schema.ts'
import { uid, revision, focusTotal, type Choice, type Change, type Plan } from './schedule.ts'
import { times, blocks, overlap, bookable } from './availability.ts'
import {
  localTime,
  type CalendarTime,
  monday,
  clock,
  lengthText,
  dayName,
  week,
  when,
  ended,
} from './dates.ts'
export function messagePlan(s: Snapshot, m: Message, at = localTime(s.zone)): Plan {
  const { today } = at
  const options: Choice[] = []
  const startDay = Math.max(today, m.day)
  const call: Entry = {
    id: uid(),
    title: m.title,
    day: startDay,
    start: m.start,
    duration: m.duration,
    account: m.via,
    kind: EventKind.Meeting,
    guests: [m.email],
  }
  const conflict = s.events.filter((e) => overlap(e, call, 15) && blocks(s, e, m.via))
  const flex = conflict[0]
  if (
    conflict.length === 1 &&
    flex.kind === EventKind.Focus &&
    !flex.pinned &&
    !flex.external &&
    !ended(flex, at) &&
    !flex.guests.length &&
    times(s, {
      day: startDay,
      owner: m.via,
      length: m.duration,
      from: m.start,
      until: m.start + m.duration,
      buffer: 15,
      skip: flex.id,
      at,
    }).includes(m.start)
  ) {
    const gap = times(s, {
      day: startDay,
      owner: flex.account,
      length: flex.duration,
      until: m.start - 15,
      skip: flex.id,
      at,
    }).at(-1)
    if (gap !== undefined)
      options.push({
        label: 'Keep ' + clock(call.start) + ' · move focus',
        why:
          'Keep all ' +
          lengthText(flex.duration) +
          ' of focus before the meeting. Other events stay in place.',
        changes: [{ before: flex, after: { ...flex, start: gap } }, { after: call }],
      })
  }
  for (let d = startDay; d < startDay + 7 && options.length < 3; d++) {
    if (d !== startDay && d - monday(d) > 4) continue
    const openings = times(s, { day: d, owner: m.via, length: m.duration, buffer: 15, at })
    const t = openings.sort((a, b) => Math.abs(a - m.start) - Math.abs(b - m.start))[0]
    if (t === undefined) continue
    options.push({
      label: dayName(d) + ' · ' + clock(t),
      why: 'A free time on your calendars with a 15-minute buffer. Confirm with the sender separately.',
      changes: [{ after: { ...call, day: d, start: t } }],
    })
  }
  return { title: m.subject, request: m.id, options, revision: revision(s) }
}

export function summary(s: Snapshot, m: Message) {
  const first = messagePlan(s, m).options[0]
  const call = first?.changes.at(-1)?.after
  return {
    title: m.subject,
    body: call
      ? m.sender +
        ' · ' +
        when(call) +
        (first.changes.length > 1 ? ' with a focus block moved.' : ' is open on your side.')
      : 'No matching time. Check your availability.',
  }
}

type SlotPlanRequest = {
  days: number[]
  length: number
  entry?: Entry
  from?: number
  until?: number
  title?: string
  kind?: Entry['kind']
  at?: CalendarTime
}
export function slotPlan(
  s: Snapshot,
  {
    days,
    length,
    entry,
    from = 540,
    until = 1080,
    title = 'Focus time',
    kind = EventKind.Focus,
    at = localTime(s.zone),
  }: SlotPlanRequest,
): Plan {
  const source: Entry = entry || {
    id: uid(),
    title,
    day: days[0],
    start: 540,
    duration: length,
    account: 'work',
    kind,
    guests: [],
  }
  const options: Choice[] = []
  const candidates = days.flatMap((day) =>
    times(s, { day, owner: source.account, length, from, until, skip: entry?.id, at })
      .filter((t) => day !== entry?.day || t !== entry.start)
      .map((start) => ({ ...source, day, start, duration: length })),
  )
  for (const candidate of candidates) {
    if (options.some(({ changes }) => changes.some(({ after }) => after && overlap(after, candidate))))
      continue
    options.push({
      label: dayName(candidate.day, { weekday: 'long' }) + ' · ' + clock(candidate.start),
      why: 'Fits ' + lengthText(length) + ' inside working hours. No other events need to move.',
      changes: [{ before: entry, after: candidate }],
    })
    if (options.length === 3) break
  }
  return {
    title: entry ? 'Move ' + entry.title : 'Protect ' + lengthText(length),
    options,
    revision: revision(s),
  }
}
export function focusPlan(s: Snapshot, day: number, at = localTime(s.zone)): Plan {
  const remaining = Math.max(0, s.goal - focusTotal(s, week(day, 7)))
  const changes: Change[] = []
  let left = remaining
  for (const d of week(day)) {
    if (!left) break
    const size = Math.max(30, Math.min(s.block, left))
    const result = slotPlan(s, { days: [d], length: size, at })
    if (result.options.length) {
      changes.push(result.options[0].changes[0])
      left = Math.max(0, left - size)
    }
  }
  const label = lengthText(changes.reduce((n, c) => n + (c.after?.duration ?? 0), 0))
  return {
    title: 'Plan focus time',
    revision: revision(s),
    options: changes.length
      ? [
          {
            label: 'Add ' + label,
            why:
              'At most one new block per workday. ' +
              (left
                ? lengthText(left) + ' would still be unscheduled.'
                : 'Your weekly target would be met.'),
            changes,
          },
        ]
      : [],
  }
}

export function preparation(s: Snapshot, target: Entry, length = 30, at = localTime(s.zone)): Plan {
  const { today } = at
  const candidates: Choice[] = []
  for (let day = target.day; day >= Math.max(today, target.day - 4); day--) {
    if (day - monday(day) > 4) continue
    const free = times(s, {
      day,
      owner: target.account,
      length,
      at,
      until: day === target.day ? Math.min(1080, target.start) : 1080,
    })
    const start = free.at(-1)
    if (start === undefined) continue
    const after: Entry = {
      id: uid(),
      title: target.title.replace(/ meeting$/i, '') + ' prep',
      account: target.account,
      kind: EventKind.Focus,
      day,
      start,
      duration: length,
      guests: [],
      note: 'Prepare for ' + target.title + ' · ' + when(target),
    }
    candidates.push({
      label: dayName(day) + ' · ' + clock(start),
      why:
        'The latest uninterrupted ' +
        lengthText(length) +
        ' on ' +
        dayName(day, { weekday: 'long' }) +
        ' before ' +
        target.title +
        '. The meeting and its guests stay unchanged.',
      changes: [{ after }],
    })
    if (candidates.length === 3) break
  }
  return { title: 'Prep for ' + target.title, options: candidates, revision: revision(s) }
}

export function offerTimes(s: Snapshot, link: LinkSpec, days: number[], at = localTime(s.zone)) {
  const available = days
    .map((day) => ({ day, slots: bookable(s, link, day, at) }))
    .filter((d) => d.slots.length)
  const offers: { day: number; start: number }[] = []
  while (offers.length < 3) {
    const len = offers.length
    for (const { day, slots } of available) {
      const start = slots.find(
        (t) => !offers.some((o) => o.day === day && Math.abs(o.start - t) < link.length + link.buffer),
      )
      if (start !== undefined) offers.push({ day, start })
      if (offers.length === 3) break
    }
    if (len === offers.length) break
  }
  return offers
}
