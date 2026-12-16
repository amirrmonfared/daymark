import type { Intent } from '../contracts.ts'
import { week, monday } from './dates.ts'
import type { Snapshot } from './schema.ts'

const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const weekdaysInText = new RegExp('\\b(' + weekdays.join('|') + ')\\b', 'g')
export function requestedDays(
  q: string,
  day: number,
  today: number,
  intent?: Intent | null,
  wholeWeek = false,
): number[] | undefined {
  const size = wholeWeek ? 7 : 5
  if (/\btomorrow\b/.test(q)) return [today + 1]
  if (/\btoday\b/.test(q)) return [today]
  const dates = q.match(weekdaysInText) ?? []
  if (dates.length)
    return [...new Set(dates)].map((d) => {
      const n = monday(today) + weekdays.indexOf(d)
      return n < today || q.includes('next ' + d) || q.includes('next week') ? n + 7 : n
    })
  if (/\bweek\b/.test(q))
    return week(q.includes('next week') ? today + 7 : q.includes('this week') ? today : day, size)
  const key = intent?.day
  if (!key) return undefined
  if (key === 'today' || key === 'tomorrow') return [today + Number(key === 'tomorrow')]
  if (key === 'next week' || key === 'week') return week(key === 'next week' ? today + 7 : day, size)
  const d = monday(today) + weekdays.indexOf(key)
  return [d < today ? d + 7 : d]
}

const units: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  an: 1,
}
function statedMinutes(q: string) {
  const text = q
    .replace(/\ba (?:quiet|free|full|solid|single) hour\b/g, 'one hour')
    .replace(/\b(?:half an hour|half hour)\b/g, '30 minutes')
    .replace(/\b(?:an|one) hour and a half\b/g, '90 minutes')
    .replace(/\b(?:a )?quarter (?:of )?an hour\b/g, '15 minutes')
  const match = text.match(
    /\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|an)[ -]*(hours?|hrs?|h|minutes?|mins?|m)(?:\b|(?=\d))/,
  )
  if (!match) return undefined
  const amount = units[match[1]] ?? Number(match[1])
  if (match[2].startsWith('m')) return Math.round(amount)
  const rest = text
    .slice((match.index ?? 0) + match[0].length)
    .match(/^\s*(?:and\s+)?(\d+)\s*m(?:in(?:ute)?s?)?\b/)
  return Math.round(amount * 60) + Number(rest?.[1] ?? 0)
}

export type TimeWindow = { from?: number; until?: number; exact?: number }
type Timing = TimeWindow & { duration?: number; explicit: boolean }
function parseClock(value: string, meridiem?: string) {
  if (value === 'noon') return 720
  if (value === 'midnight') return 0
  const [hour, minute = '0'] = value.replace(/\s*[ap]m$/, '').split(':')
  const suffix = value.match(/[ap]m$/)?.[0] ?? meridiem
  if (Number(minute) > 59 || Number(hour) > 23 || (suffix && (Number(hour) > 12 || Number(hour) === 0)))
    return NaN
  return (suffix ? (Number(hour) % 12) + (suffix === 'pm' ? 12 : 0) : Number(hour)) * 60 + Number(minute)
}
const clockToken = '(?:noon|midnight|\\d{1,2}(?::\\d{2})?(?:\\s*[ap]m)?)'
const rangePattern = new RegExp(
  '\\b(?:from|between)\\s+(' + clockToken + ')\\s*(?:to|and|until|[-–])\\s*(' + clockToken + ')\\b',
)
const boundPattern = new RegExp(
  '\\b(no later than|no earlier than|by|before|until|after|from|at|past)\\s+(' + clockToken + ')\\b',
  'g',
)
export function requestedTime(q: string, intent?: Intent | null): Timing | undefined {
  const specified = statedMinutes(q)
  let duration = specified
  if (
    duration === undefined &&
    intent?.minutes &&
    /\b(?:hour|minutes|minute|hours|mins|stunden)\b/.test(q)
  )
    duration = intent.minutes
  if (duration !== undefined && (duration < 15 || duration > 540)) return
  const range = q.match(rangePattern)
  const bounds = [...q.matchAll(boundPattern)]
  if (bounds.filter(([, word]) => word === 'at').length > 1) return
  const morning = /\bmorning\b|before lunch/.test(q)
  const afternoon = /\bafternoon\b|after lunch/.test(q)
  const result: Timing = { duration, explicit: specified !== undefined }
  if (morning) result.until = 720
  if (afternoon) result.from = 780
  if (range) {
    const suffix = range[2].match(/[ap]m$/)?.[0]
    const infer = suffix && parseClock(range[1]) < parseClock(range[2]) % 720 ? suffix : undefined
    const left = parseClock(range[1], infer)
    const right = parseClock(range[2])
    result.from = Math.max(left, result.from ?? 0)
    result.until = Math.min(right, result.until ?? 1440)
    if (range[0].startsWith('from')) {
      if (specified !== undefined && specified !== right - left) return
      result.exact = left
      result.duration = right - left
      if (result.duration < 15 || result.duration > 540) return
      result.explicit = true
    }
  } else if (bounds.length) {
    for (const [, word, value] of bounds) {
      const t = parseClock(value, afternoon && Number(value) < 12 ? 'pm' : undefined)
      if (['before', 'until', 'by', 'no later than'].includes(word))
        result.until = Math.min(t, result.until ?? 1440)
      else if (word === 'at') result.exact = t
      else result.from = Math.max(t, result.from ?? 0)
    }
  } else {
    const explicit = q.match(/\b(?:\d{1,2}:\d\d\s*(?:[ap]m)?|\d{1,2}\s*[ap]m|noon|midnight)\b/)?.[0]
    if (explicit) result.exact = parseClock(explicit)
  }
  if ([result.from, result.until, result.exact].some((t) => t !== undefined && !Number.isFinite(t)))
    return
  if ((result.from ?? 0) >= (result.until ?? 1440)) return
  if (
    result.exact !== undefined &&
    (result.exact < (result.from ?? 0) || result.exact + (result.duration ?? 1) > (result.until ?? 1440))
  )
    return
  return result
}

export function destination(s: Snapshot, q: string) {
  const match = s.accounts.filter((a) =>
    [a.name, a.address].some((n) => {
      const value = n.toLowerCase()
      if (!value || value === 'local calendar') return false
      return [
        'on ',
        'in ',
        'on my ',
        'in my ',
        'on the ',
        'in the ',
        'calendar ',
        'using ',
        'to my ',
      ].some((prefix) => {
        const token = ' ' + prefix + value
        const input = ' ' + q
        const offset = input.indexOf(token)
        return offset >= 0 && !/\w/.test(input[offset + token.length] ?? '')
      })
    }),
  )
  if (match.length === 1) return match[0].id
  const named =
    /\b(?:on|in|using)\s+(?:the |my )?(?!my calendar\b|the calendar\b)[\w -]+ calendar\b|\bcalendar\s+[\w.-]+@/.test(
      q,
    )
  const trailing = q
    .replace(/\b(?:work|working|focus) on /g, '')
    .match(/\bon (?:the |my )?([a-z][\w.-]*(?:@[\w.-]+)?)\s*[?.!]?$/)?.[1]
  const unknown =
    trailing &&
    !weekdays.includes(trailing) &&
    !['today', 'tomorrow', 'it', 'time', 'this', 'calendar'].includes(trailing)
  if (match.length || named || unknown) return null
  return undefined
}
