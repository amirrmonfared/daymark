import { normalize, unsupported } from './language.ts'
import { Action, type Intent } from '../contracts.ts'
import { type Entry, type Snapshot, EventKind } from './schema.ts'
import { type Plan, alerts, mainAccount, focusTotal } from './schedule.ts'
import { type CalendarTime, localTime, week, dayName, ended, clock, lengthText } from './dates.ts'
import { preparation, offerTimes, focusPlan, messagePlan } from './planning.ts'
import { destination, requestedDays, requestedTime } from './constraints.ts'
import { slotPlan } from './slots.ts'
import { times, unavailable } from './availability.ts'
import { explainBrief } from './brief.ts'

export type Answer = {
  week?: number[]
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
const stage = (plan: Plan): Resolution => ({ type: Result.Plan, plan })
const reply = (answer: Answer): Resolution => ({ type: Result.Answer, answer })

function classify(q: string, intent?: Intent | null) {
  if (/how (?:much|many)|meeting load|time breakdown|focus deficit|time audit/.test(q))
    return Action.Insights
  if (/(?:offer|share|suggest).*times|share.*availability/.test(q)) return Action.Offer
  if (
    /\b(?:am i|do i have|is there|when|what|could i|can i|availability)\b/.test(q) &&
    /\b(?:free|open|available|availability|slot|room|time off|opening|in the way|earliest|latest)\b/.test(
      q,
    )
  )
    return Action.Free
  if (
    /\b(?:agenda|brief|when is|when's|walk me through|show me)\b|what.*(?:on|next|today|look like|meeting)|summar/.test(
      q,
    )
  )
    return Action.Agenda
  if (/\b(?:move|reschedule|shift|push|postpone)\b/.test(q)) return Action.Move
  if (/(?:prepare|prep)\s+(?:for|before)\b/.test(q)) return Action.Prep
  if (/^(?:who|when|what|where|why|do i|did i|am i|is my)\b/.test(q)) return Action.Agenda
  if (
    /^(?:book|schedule|create|add|pencil in)\b|\b(?:appointment|call|meeting|session|pencil in lunch|catch[- ]up|sync)\b/.test(
      q,
    ) &&
    !/\bfocus\b/.test(q)
  )
    return Action.Create
  if (
    /\b(?:focus|find|block|protect|reserve|carve out|set aside|deep work|writing|quiet (?:time|hour)|uninterrupted)\b/.test(
      q,
    )
  )
    return Action.Focus
  return intent?.action ?? Action.Unknown
}

function mentionsTitle(text: string, title: string) {
  const source = text.toLowerCase()
  const needle = title.trim().toLowerCase()
  if (!needle) return false
  let start = source.indexOf(needle)
  while (start !== -1) {
    const before = source[start - 1] ?? ''
    const after = source[start + needle.length] ?? ''
    if (!/[\p{L}\d]/u.test(before + after)) return true
    start = source.indexOf(needle, start + needle.length)
  }
  return false
}
function subject(text: string, intent: Intent | null | undefined, meeting: boolean) {
  const quoted = text.match(/["“]([^"”]+)["”]/)?.[1]
  const named = text.match(
    /\bfor\s+([a-z][\w '\u00c0-\u024f-]*?)(?=\s+(?:today|tomorrow|this|next|on|at|before|by|after|between|monday|tuesday|wednesday|thursday|friday)\b|$)/i,
  )?.[1]
  const grounded = intent?.title && mentionsTitle(text, intent.title) ? intent.title : undefined
  const title =
    quoted ||
    grounded ||
    named ||
    (meeting ? text.replace(/^(?:schedule|create|book|add)\s+(?:an?\s+)?/i, '') : 'Focus time')
  return (title.trim() || (meeting ? 'Meeting' : 'Focus time')).slice(0, 160)
}
export async function resolveRequest({
  schedule: s,
  day,
  text,
  at = localTime(s.zone),
  interpret,
}: Request): Promise<Resolution> {
  const q = normalize(text)
  const note = (message: string, items?: Entry[]) => reply({ title: text, text: message, items })
  const stop = unsupported(q, s.zone)
  if (stop) return note(stop)
  if (/booking link|scheduling link/.test(q)) return { type: Result.Links }
  if (/\binbox\b|review (?:my )?(?:email|requests)/.test(q)) return { type: Result.Inbox }
  if (
    /^(?:please )?(?:plan|finish|complete|fill|reach) (?:my )?(?:(?:weekly )?focus(?: goal)?|week|goal)\b/.test(
      q,
    )
  ) {
    const target = q.includes('next week') ? at.today + 7 : q.includes('this week') ? at.today : day
    if (focusTotal(s, week(target, 7)) >= s.goal) return note('Your weekly focus target is covered.')
    return stage(focusPlan(s, target, at))
  }
  const intent = await interpret?.(text)
  const action = classify(q, intent)
  const info = action === Action.Insights || action === Action.Agenda
  const days = requestedDays(q, day, at.today, intent, info) ?? week(day, info ? 7 : 5)
  const timing = requestedTime(q, intent)
  if (!timing) return note('Choose a valid start and a duration between 15 minutes and 9 hours.')
  const { duration, from, until, exact } = timing
  const specified = destination(s, q)
  if (specified === null)
    return note('I can’t identify a single calendar. Use the exact name from My calendars.')
  const owner = specified ?? 'work'
  if (action === Action.Insights)
    return reply({
      title: text,
      text: explainBrief(s, days, at, specified),
      week: days.length === 7 && !specified ? days : undefined,
    })
  if (action === Action.Agenda) {
    const named = /^when (?:is|was)|^when's/.test(q)
    const list = s.events
      .filter(
        (e) =>
          (!named || mentionsTitle(text, e.title)) &&
          days.includes(e.day) &&
          (!specified || e.account === owner) &&
          (!q.includes('meeting') || e.kind === EventKind.Meeting) &&
          e.start < (exact === undefined ? (until ?? 1440) : exact + 1) &&
          e.start + e.duration > (exact ?? from ?? 0),
      )
      .sort((a, b) => a.day - b.day || a.start - b.start)
    const count = new Set(list.map((e) => e.account)).size
    return note(
      list.length
        ? list.length +
            ' event' +
            (list.length === 1 ? '' : 's') +
            ' across ' +
            count +
            ' calendar' +
            (count === 1 ? '' : 's') +
            '.'
        : 'No events in that period.',
      list,
    )
  }
  if (action === Action.Free) {
    const length = duration || 30
    const down = unavailable(s, owner)
    if (down) return note('Check ' + down.name + ' before relying on availability.')
    const choices = days.flatMap((day) => {
      const starts = times(s, {
        day,
        owner,
        length,
        from: exact ?? from,
        until: exact === undefined ? until : Math.min(exact + length, until ?? 1440),
        at,
      })
      let end = 0
      return starts.flatMap((start) => {
        if (start < end) return []
        end = start + length
        return [dayName(day) + ' at ' + clock(start)]
      })
    })
    return note(
      choices.length
        ? 'You have ' +
            lengthText(length) +
            ' free on ' +
            choices.slice(0, 3).join(', ') +
            '. Nothing reserved.'
        : 'No ' + lengthText(length) + ' opening matches your request during planning hours.',
    )
  }
  if (action === Action.Offer) {
    const active = s.links.filter((l) => l.active && (!specified || l.account === owner))
    const named = active.filter((l) => mentionsTitle(text, l.name))
    const matches = named.length
      ? named
      : duration
        ? active.filter((l) => l.length === duration)
        : active
    if (matches.length > 1)
      return note('Which scheduling link? Include the name of the link in your request.')
    const link = matches[0] ?? active[0]
    if (!link) return { type: Result.Links }
    if (timing.explicit && duration !== link.length)
      return note('Make a scheduling link for that length first.')
    const offers = offerTimes(s, link, days, at, timing)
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
  if (action === Action.Move || action === Action.Prep) {
    const found = s.events
      .filter(
        (e) => !ended(e, at) && (!specified || e.account === owner) && mentionsTitle(text, e.title),
      )
      .sort((a, b) => a.day - b.day || a.start - b.start)
    const moving = found[0]
    if (!moving) return note('Use the event title and a day, or select the event on your calendar.')
    if (found.length > 1) return note('Which event do you mean? Select one to plan a change.', found)
    if (action === Action.Prep)
      return stage(
        preparation(s, moving, duration || 30, at, {
          days: requestedDays(q, day, at.today),
          from,
          until,
          exact,
        }),
      )
    if (moving.pinned || moving.external)
      return note('That event is pinned. Open it to see your options.', [moving])
    return stage({
      ...slotPlan(s, {
        days,
        length: timing.explicit && duration ? duration : moving.duration,
        entry: moving,
        at,
        from,
        until,
        exact,
      }),
      fromPrompt: text,
    })
  }
  if (action === Action.Create || action === Action.Focus) {
    const meeting = action === Action.Create
    const length = duration || (meeting ? 30 : s.block)
    const title = subject(text, intent, meeting)
    return stage({
      ...slotPlan(s, {
        days,
        length,
        from,
        until,
        exact,
        account: owner,
        title,
        at,
        kind: meeting ? EventKind.Meeting : EventKind.Focus,
      }),
      fromPrompt: text,
    })
  }
  const requests = alerts(s).filter((m) => m.sender && q.includes(m.sender.toLowerCase()))
  if (requests.length === 1 && q.includes('request')) return stage(messagePlan(s, requests[0], at))
  return note('Try “Find 90 minutes Friday”, “Offer times for an intro call”, or “Brief me on today”.')
}
