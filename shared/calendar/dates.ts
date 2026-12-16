import type { Entry } from './schema.ts'
export type CalendarTime = ReturnType<typeof localTime>
export const ended = (e: Entry, { today, now }: CalendarTime) =>
  e.day < today || (e.day === today && e.start + e.duration <= now)
export const date = (d: number) => new Date(Date.UTC(1970, 0, 5 + d))
export function localTime(tz: string, instant = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instant)
      .map((x) => [x.type, x.value]),
  )
  const today = dayOffset(new Date(Date.UTC(+p.year, +p.month - 1, +p.day)))
  return { today, now: +p.hour * 60 + +p.minute }
}
export const dayOffset = (dt: Date) => Math.round((dt.valueOf() - date(0).valueOf()) / 86400000)
export const iso = (d: number) => date(d).toISOString().slice(0, 10)
export const dayName = (
  day: number,
  options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' },
) => date(day).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' })
export const monday = (day: number) => 7 * Math.floor(day / 7)
export const week = (d: number, length = 5) => Array.from({ length }, (_, i) => monday(d) + i)
export const pad = (n: number) => String(n).padStart(2, '0')
export const clock = (m: number) => pad(Math.floor(m / 60)) + ':' + pad(m % 60)
export const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
export const range = (e: Pick<Entry, 'start' | 'duration'>) =>
  clock(e.start) + ' – ' + clock(e.start + e.duration)
export const when = (e: Entry) => dayName(e.day) + ' · ' + range(e)
export const lengthText = (m: number) =>
  [m >= 60 ? Math.floor(m / 60) + 'h' : '', m % 60 || !m ? (m % 60) + 'm' : ''].filter(Boolean).join(' ')
