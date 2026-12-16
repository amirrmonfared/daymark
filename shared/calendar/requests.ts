import type { Intent } from '../contracts.ts'
import { type Entry, type Snapshot, EventKind } from './schema.ts'
import { type Plan, alerts, mainAccount, focusTotal } from './schedule.ts'
import {
  type CalendarTime,
  localTime,
  week,
  dayName,
  ended,
  clock,
  lengthText,
  minutes,
} from './dates.ts'
import { preparation, offerTimes, focusPlan, slotPlan, messagePlan } from './planning.ts'

export type Answer = {
  title: string
  text: string
  items?: Entry[]
  offer?: { address: string; lines: string[] }
}

export const Result = { Plan: 'plan', Answer: 'answer', Links: 'links', Inbox: 'inbox' } as const
type Resolution =
  | { type: typeof Result.Plan; plan: Plan }
  | { type: typeof Result.Answer; answer: Answer }
  | { type: typeof Result.Links | typeof Result.Inbox }
type Request = {
  schedule: Snapshot
  day: number
  text: string
  at?: CalendarTime
  interpret?: (text: string) => Promise<Intent | null>
}

function requestedDays(q: string, day: number, today: number, intent?: Intent | null) {
  const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
  const idx = weekdays.findIndex((d) => q.includes(d))
  const key = q.includes('tomorrow')
    ? 'tomorrow'
    : q.includes('today')
      ? 'today'
      : idx !== -1
        ? weekdays[idx]
        : q.includes('next week')
          ? 'next week'
          : q.includes('week')
            ? 'week'
            : intent?.day || 'week'
  const weekday = weekdays.indexOf(key)
  const target = week(today, 7)[weekday]
  return weekday !== -1
    ? [target < today || q.includes('next ' + key) ? target + 7 : target]
    : key === 'tomorrow'
      ? [today + 1]
      : key === 'today'
        ? [today]
        : key === 'next week'
          ? week(today + 7)
          : week(day)
}

function requestedTime(q: string, intent?: Intent | null) {
  const match = q.match(/(\d+(?:\.\d+)?)\s*(h(?:our)?s?|m(?:in(?:ute)?s?)?)\b/)
  const duration = match
    ? Math.round(Number(match[1]) * (match[2].startsWith('h') ? 60 : 1))
    : intent?.minutes || 0
  const exact = q.match(/\b(\d{1,2})(?::(\d{2})\s*([ap]m)?|\s*([ap]m))\b/)
  const suffix = exact?.[3] || exact?.[4]
  const fixed = exact
    ? (suffix ? (Number(exact[1]) % 12) + (suffix === 'pm' ? 12 : 0) : Number(exact[1])) * 60 +
      Number(exact[2] || 0)
    : intent?.time
      ? minutes(intent.time)
      : undefined
  const from =
    fixed ??
    (q.includes('afternoon') || (!q.includes('morning') && intent?.period === 'afternoon') ? 780 : 540)
  const until =
    q.includes('morning') || (!q.includes('afternoon') && intent?.period === 'morning') ? 720 : 1080
  const end = (length: number) => (fixed !== undefined ? Math.min(1440, fixed + length) : until)
  if (
    (suffix && (Number(exact?.[1]) > 12 || Number(exact?.[1]) === 0)) ||
    ((match || duration) && duration < 15) ||
    duration > 540 ||
    Number(exact?.[2]) >= 60 ||
    from >= 1440
  )
    return undefined

  return { duration, from, end, explicitDuration: !!match }
}

const stage = (plan: Plan): Resolution => ({ type: Result.Plan, plan })
const reply = (answer: Answer): Resolution => ({ type: Result.Answer, answer })

export async function resolveRequest({
  schedule: s,
  day,
  text,
  at = localTime(s.zone),
  interpret,
}: Request): Promise<Resolution> {
  const q = text.trim().toLowerCase()
  const note = (message: string, items?: Entry[]) => reply({ title: text, text: message, items })
  if (/booking link|scheduling link/.test(q)) return { type: Result.Links }
  if (/inbox|email|requests/.test(q)) return { type: Result.Inbox }
  if (/focus goal|plan (my )?(week|focus)|finish (my )?goal/.test(q)) {
    const target = q.includes('next week') ? at.today + 7 : day
    if (focusTotal(s, week(target, 7)) >= s.goal) return note('Your weekly focus target is covered.')
    return stage(focusPlan(s, target, at))
  }
  const request = alerts(s).find((m) => m.sender && q.includes(m.sender.toLowerCase()))
  if (request) return stage(messagePlan(s, request, at))

  const intent = await interpret?.(text)
  const days = requestedDays(q, day, at.today, intent)
  const time = requestedTime(q, intent)
  if (!time) return note('Choose a valid start and a duration between 15 minutes and 9 hours.')
  const { duration, from, end, explicitDuration } = time
  if (/(offer|share|suggest).*times|availability/.test(q) || intent?.action === 'offer') {
    const active = s.links.filter((l) => l.active)
    const link =
      active.find((l) => q.includes(l.name.toLowerCase())) ||
      active.find((l) => l.length === duration) ||
      active[0]
    if (!link) return { type: Result.Links }
    if (explicitDuration && duration !== link.length)
      return note('Make a scheduling link for that length first.')
    const offers = offerTimes(s, link, days, at)
    if (!offers.length)
      return note('No times match. Use Check times in Scheduling links to see which rules apply.')
    return reply({
      title: link.name + ' · ' + lengthText(link.length),
      text: 'These options fit your link’s buffers and calendars. No time has been reserved.',
      offer: {
        address: mainAccount(s, link.account).address,
        lines: offers.map((o) => dayName(o.day) + ' · ' + clock(o.start)),
      },
    })
  }
  const found = s.events
    .filter(
      (e) =>
        !ended(e, at) &&
        (q.includes(e.title.toLowerCase()) || e.title.toLowerCase() === intent?.title?.toLowerCase()),
    )
    .sort((a, b) => a.day - b.day || a.start - b.start)
  const moving = found[0]
  if (
    /move|reschedule|shift/.test(q) ||
    intent?.action === 'move' ||
    intent?.action === 'prep' ||
    (moving && q.includes('prep'))
  ) {
    if (!moving) return note('Use the event title and a day, or select the event on your calendar.')
    if (found.length > 1) return note('Which event do you mean? Select one to plan a change.', found)
    if (q.includes('prep') || intent?.action === 'prep')
      return stage(preparation(s, moving, duration || 30, at))
    if (moving.pinned) return note('That event is pinned. Open it to see your options.', [moving])
    return stage({
      ...slotPlan(s, {
        days,
        length: moving.duration,
        entry: moving,
        at,
        from,
        until: end(moving.duration),
      }),
      fromPrompt: text,
    })
  }
  if (/agenda|brief|what.*(on|next|today)|summar/.test(q) || intent?.action === 'agenda') {
    const list = s.events
      .filter((e) => days.includes(e.day) && (!q.includes('meeting') || e.kind === EventKind.Meeting))
      .sort((a, b) => a.day - b.day || a.start - b.start)
    return note(
      list.length
        ? list.length +
            ' events across ' +
            new Set(list.map((e) => e.account)).size +
            ' calendars. ' +
            lengthText(focusTotal(s, days)) +
            ' of focus time in this period.'
        : 'No events in that period.',
      list,
    )
  }
  const meeting =
    intent?.action === 'create' || (/^(schedule|add|create|book)\b/.test(q) && !q.includes('focus'))
  if (
    meeting ||
    intent?.action === 'focus' ||
    /focus|free|find|block|protect|reserve|time|prep|deep work/.test(q)
  ) {
    const length = duration || (meeting ? 30 : s.block)
    const title = intent?.title || (meeting ? text.trim().slice(0, 120) : 'Focus time')
    const proposal = slotPlan(s, {
      days,
      length,
      from,
      until: end(length),
      title,
      at,
      kind: meeting ? EventKind.Meeting : EventKind.Focus,
    })
    if (meeting) {
      proposal.title = 'Schedule ' + title
    }
    return stage({ ...proposal, fromPrompt: text })
  }
  return note('Try “Find 90 minutes Friday”, “Offer times for an intro call”, or “Brief me on today”.')
}
