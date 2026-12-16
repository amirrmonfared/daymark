import { normalize, unsupported } from './language.ts'
import { type Plan, revision } from './schedule.ts'
import type { Snapshot } from './schema.ts'
import { type CalendarTime, localTime } from './dates.ts'
import { destination, requestedDays, requestedTime } from './constraints.ts'
import { slotPlan } from './slots.ts'

export function refinePlan(
  s: Snapshot,
  plan: Plan,
  index: number,
  text: string,
  at: CalendarTime = localTime(s.zone),
): Plan | string {
  const base = plan.slot
  if (!base) return 'Choose a single block to refine.'
  if (plan.revision !== revision(s)) return 'The calendar changed. Make a new plan first.'
  const selected = plan.options[index]?.changes[0]?.after
  const q = normalize(text)
  const stop = unsupported(q, s.zone)
  if (stop) return stop
  if (/\b(?:move|reschedule|book|create)\b/.test(q))
    return 'Adjust the day, time, duration or calendar here. Discard to start over.'
  const account = destination(s, q)
  if (account === null) return 'Which calendar? Use its exact name.'
  if (base.entry && account && base.entry.account !== account)
    return 'Keep this event on its original calendar.'
  const timing = requestedTime(q)
  if (!timing) return 'Check the start and duration. Try “45 minutes after 2pm”.'
  const later = /\blater\b/.test(q)
  const earlier = /\bearlier\b/.test(q)
  const start = selected?.start ?? base.exact
  const changedDays = requestedDays(q, selected?.day ?? base.days[0], at.today)
  const window = timing.from !== undefined || timing.until !== undefined || timing.exact !== undefined
  const shorter = /\bshorter\b/.test(q)
  if (!account && !changedDays && !timing.duration && !window && !later && !earlier && !shorter)
    return 'Try “Friday afternoon”, “45 minutes” or “on Personal”.'
  const relative =
    (later || earlier) &&
    timing.duration &&
    /\b(?:minutes?|mins?|m|hours?|hrs?|h)\s+(?:later|earlier)\b/.test(q)
  if (earlier && later) return 'Choose either an earlier or a later start.'
  const length = relative
    ? base.length
    : (timing.duration ?? (shorter ? Math.max(15, base.length - 15) : base.length))
  const days = changedDays ?? (selected ? [selected.day] : base.days)
  const spec = { ...base, days, account: account ?? base.account, length }
  if (window) {
    spec.from = timing.from
    spec.until = timing.until
    spec.exact = timing.exact
  } else if (later || earlier) {
    spec.exact = undefined
    if (start === undefined) return 'Choose a time window first, for example “after 2pm”.'
    if (relative && timing.duration) {
      spec.exact = start + (later ? 1 : -1) * timing.duration
      if (spec.exact < 0 || spec.exact + length > 1440) return 'Choose a time within the same day.'
    } else if (later) spec.from = Math.max(spec.from ?? 0, start + 15)
    else spec.until = Math.min(spec.until ?? 1440, start)
  } else if (!changedDays && selected && (length !== base.length || !!account)) {
    spec.exact = selected.start
  }
  return { ...slotPlan(s, { ...spec, at }), fromPrompt: text }
}
