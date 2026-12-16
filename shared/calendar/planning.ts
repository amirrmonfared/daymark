import { preferredTime } from './slots.ts'
import type { TimeWindow } from './constraints.ts'
import {
  type Entry,
  type Snapshot,
  type Message,
  type LinkSpec,
  EventKind,
  defaultHours,
} from './schema.ts'
import { uid, revision, focusTotal, type Choice, type Plan } from './schedule.ts'
import { times, blocks, overlap, bookable } from './availability.ts'
import { localTime, monday, clock, lengthText, dayName, week, when, ended } from './dates.ts'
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
  const buffer = Math.max(15, s.hours?.buffer ?? 0)
  const conflict = s.events.filter((e) => overlap(e, call, buffer) && blocks(s, e, m.via))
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
      buffer,
      skip: flex.id,
      at,
    }).includes(m.start)
  ) {
    const gap = times(s, {
      day: startDay,
      owner: flex.account,
      length: flex.duration,
      until: m.start - buffer,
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
    const openings = times(s, { day: d, owner: m.via, length: m.duration, buffer, at })
    const t = openings.sort((a, b) => Math.abs(a - m.start) - Math.abs(b - m.start))[0]
    if (t === undefined) continue
    options.push({
      label: dayName(d) + ' · ' + clock(t),
      why: 'A free time with a ' + buffer + '-minute buffer. Confirm with the sender separately.',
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

export function focusPlan(s: Snapshot, day: number, at = localTime(s.zone)): Plan {
  const scheduled = focusTotal(s, week(day, 7))
  const remaining = Math.max(0, s.goal - scheduled)
  const options: Choice[] = []
  const additions: Entry[] = []
  let left = remaining
  // Keep the first pass evenly distributed. Offer a second pass only when it adds time.
  for (const extra of [false, true]) {
    const count = additions.length
    for (const date of week(day)) {
      if (left < 15) break
      const duration = Math.min(left, s.block)
      const slots = times(
        { ...s, events: s.events.concat(additions) },
        { day: date, owner: 'work', length: duration, at },
      ).filter((start) => !additions.some((e) => overlap(e, { day: date, start, duration }, 30)))
      const start = slots.find((t) => preferredTime(s, t, duration)) ?? slots[0]
      if (start === undefined) continue
      additions.push({
        id: uid(),
        title: 'Focus time',
        account: 'work',
        kind: EventKind.Focus,
        day: date,
        start,
        duration,
        guests: [],
      })
      left -= duration
    }
    if (additions.length === count) break
    options.push({
      label: (extra ? 'More focus' : 'One per day') + ' · ' + lengthText(remaining - left),
      why: extra
        ? 'Up to two new blocks per workday, at least 30 minutes apart.'
        : 'One new block per workday.',
      changes: [...additions]
        .sort((a, b) => a.day - b.day || a.start - b.start)
        .map((after) => ({ after })),
    })
    if (left < 15) break
  }
  return {
    title: 'Plan focus time',
    revision: revision(s),
    options,
    weekly: { target: s.goal, scheduled },
    reason: options.length
      ? undefined
      : remaining
        ? 'No preferred block fits this week. Choose a smaller block in Focus time.'
        : 'Your weekly focus target is covered.',
  }
}

export function preparation(
  s: Snapshot,
  target: Entry,
  length = 30,
  at = localTime(s.zone),
  constraints: TimeWindow & { days?: number[] } = {},
): Plan {
  const { today } = at
  const hours = s.hours ?? defaultHours
  const candidates: Choice[] = []
  for (let day = target.day; day >= Math.max(today, target.day - 4); day--) {
    if (constraints.days ? !constraints.days.includes(day) : day - monday(day) > 4) continue
    const free = times(s, {
      day,
      owner: target.account,
      length,
      at,
      from: constraints.exact ?? constraints.from,
      until: Math.min(
        hours.end,
        day === target.day ? target.start : 1440,
        constraints.until ?? 1440,
        constraints.exact !== undefined ? constraints.exact + length : 1440,
      ),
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

export function offerTimes(
  s: Snapshot,
  link: LinkSpec,
  days: number[],
  at = localTime(s.zone),
  window: { from?: number; until?: number; exact?: number } = {},
) {
  const available = days
    .map((day) => ({
      day,
      slots: bookable(s, link, day, at).filter(
        (start) =>
          start >= (window.from ?? 0) &&
          start + link.length <= (window.until ?? 1440) &&
          (window.exact === undefined || start === window.exact),
      ),
    }))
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
