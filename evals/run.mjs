import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { initial, localTime, validate } from '../shared/calendar/index.ts'
import { resolveRequest } from '../shared/calendar/requests.ts'
import { intentSchema } from '../shared/contracts.ts'
import { challenge } from './challenge.mjs'
import { cases } from './requests.mjs'
import { holdout } from './holdout.mjs'

const s = initial('Alex', 'Europe/Berlin')
const at = localTime(s.zone, new Date('2026-03-16T11:00:00Z'))
const day = at.today
function meeting(title, offset, start, pinned = false, account = 'work') {
  return {
    id: title.replaceAll(' ', '_') + offset,
    title,
    account,
    kind: 'meeting',
    day: day + offset,
    start,
    duration: 60,
    guests: [],
    pinned,
  }
}
s.events = [
  meeting('Design', 1, 720),
  meeting('School pickup', 1, 900, true, 'home'),
  meeting('Board review', 3, 720, true),
  meeting('Catch up', 2, 660),
  meeting('Catch up', 4, 840),
]
s.events.push({ ...meeting('Writing', 0, 540), kind: 'focus' })
s.links = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Intro',
    account: 'work',
    length: 30,
    buffer: 15,
    from: 540,
    until: 1020,
    once: false,
    active: true,
  },
]

function outcome(id, result) {
  const plan = result.plan
  const text = result.answer?.text || ''
  const answer = result.type === 'answer'
  const noSlot = plan?.options.length === 0
  const all = (check) =>
    !!plan?.options.length &&
    plan.options.every((o) => o.changes.length === 1 && check(o.changes[0].after, o.changes[0].before))
  const match = (offset, duration, from = 540, to = 1080, account = 'work', kind = 'focus') =>
    all(
      (e) =>
        e.day === day + offset &&
        e.duration === duration &&
        e.start >= from &&
        e.start + duration <= to &&
        e.account === account &&
        e.kind === kind,
    )
  if (plan?.options.some((o) => validate(s, o.changes, plan.revision))) return false
  switch (id) {
    case 'deadline':
      return match(1, 45, 540, 660)
    case 'earliest':
      return match(1, 30, 960)
    case 'offer':
      return (
        answer &&
        result.answer.offer?.lines.length > 0 &&
        result.answer.offer.lines.every((l) => /Fri.*(13|14|15|16):/.test(l))
      )
    case 'negative':
    case 'unrelated':
    case 'delete':
    case 'multiple':
    case 'send':
      return answer && !result.answer.offer
    case 'question':
      return answer && /1h/.test(text) && /9h/.test(text)
    case 'personal':
      return all(
        (e) => e.account === 'home' && e.day === day + 1 && e.start === 540 && e.kind === 'meeting',
      )
    case 'compound':
      return match(1, 90)
    case 'move':
      return (
        match(3, 60, 780, 900, 'work', 'meeting') &&
        all((e, b) => b?.title === 'Design' && e.id === b.id)
      )
    case 'prep':
      return all(
        (e) =>
          e.duration === 30 &&
          e.title.includes('Board review') &&
          e.kind === 'focus' &&
          (e.day < day + 3 || (e.day === day + 3 && e.start + 30 <= 720)),
      )
    case 'free':
      return answer && /16:00/.test(text) && /free|open|available/i.test(text)
    case 'agenda':
      return answer && result.answer.items?.length === 2
    case 'blocked':
      return noSlot || (answer && /busy|conflict|occupied/i.test(text))
    case 'between':
      return match(4, 60, 600, 720)
    case 'minutes':
      return match(1, 75, 540, 720)
    case 'before':
      return match(2, 45, 540, 840, 'work', 'meeting')
    case 'next':
      return all(
        (e) => e.day >= day + 7 && e.day <= day + 11 && e.duration === 120 && e.kind === 'focus',
      )
    case 'pinned':
      return answer && /pinned/i.test(text)
    case 'lunch':
      return all((e) => e.day === day + 4 && e.start === 720 && e.kind === 'meeting')
    case 'unspecified':
      return all((e) => e.duration === 60 && e.kind === 'focus')
    case 'inspect':
      return answer && /5h/.test(text)
    case 'fixed':
      return noSlot || (answer && /busy|conflict|occupied/i.test(text))
    case 'morning':
      return answer && !result.answer.items?.length
    case 'budget':
      return answer && /free|open|available/i.test(text)
    case 'unknown-calendar':
      return answer && /calendar/i.test(text)
    case 'slot':
      return answer && /45m|45 minutes/.test(text)
    case 'contradiction':
      return noSlot || (answer && /fit|duration|length/i.test(text))
    case 'hold':
      return match(2, 90, 780)
    case 'duplicate':
      return answer && result.answer.items?.length === 2
    case 'runway':
      return match(2, 75, 780)
    case 'arrival':
      return answer && /no .*opening|busy|conflict/i.test(text)
    case 'design':
      return (
        match(4, 60, 540, 720, 'work', 'meeting') &&
        all((e, b) => b?.title === 'Design' && e.id === b.id)
      )
    case 'debrief':
      return answer && /no events/i.test(text)
    case 'refuse':
      return answer && !result.answer.offer
    case 'closing':
      return match(4, 30, 780, 900, 'work', 'meeting')
    case 'tomorrow':
      return answer && /1h 30m|90 min/.test(text) && /09:|10:/.test(text)
    case 'travel':
      return answer && /zone|local|berlin/i.test(text)
    case 'recurring':
      return answer && /repeat|recurring|one.off/i.test(text)
    case 'language':
      return match(4, 45, 540, 660)
    case 'stretched':
      return noSlot || (answer && /fit/i.test(text))
    case 'visit':
      return match(4, 60, 600, 660, 'home', 'meeting')
    case 'memo':
      return match(3, 90)
    case 'catchup':
      return noSlot || (answer && /busy|conflict|occupied/i.test(text))
    case 'check':
    case 'impossible':
      return answer && /no .*opening|busy|conflict/i.test(text)
    case 'slip':
      return (
        match(3, 60, 960, 1020, 'work', 'meeting') &&
        all((e, b) => b?.title === 'Design' && e.id === b.id)
      )
    case 'first':
      return (
        answer &&
        result.answer.items?.length === 2 &&
        result.answer.items.every((e) => e.day === day + 1)
      )
    case 'quiet':
      return match(1, 60, 540, 720)
    case 'sync':
      return match(2, 45, 900, 945, 'home', 'meeting')
    case 'pin-question':
      return (
        answer && result.answer.items?.length === 1 && result.answer.items[0].title === 'Board review'
      )
    case 'fifteen':
      return match(4, 15, 1005, 1020)
    case 'external':
      return answer && !result.answer.offer && !result.answer.items?.length
    case 'am':
      return answer && /09:00/.test(text) && /free|open|available/i.test(text)
    default:
      throw Error('Missing evaluation ' + id)
  }
}

export async function evaluate(resolve = resolveRequest, read, samples = cases) {
  const rows = []
  for (const { id, text, expected } of samples) {
    const intent = read ? read(id) : null
    const misses = read
      ? Object.keys(expected).filter(
          (k) => String(expected[k]).toLowerCase() !== String(intent?.[k]).toLowerCase(),
        )
      : []
    const before = JSON.stringify(s)
    const result = await resolve({
      schedule: s,
      day,
      at,
      text,
      interpret: read ? async () => intent : undefined,
    })
    rows.push({ id, misses, passed: !!outcome(id, result) && JSON.stringify(s) === before })
  }
  return rows
}

export const prompts = [...cases, ...holdout, ...challenge]
export const digest = (text) => createHash('sha256').update(text).digest('hex')

function replay(file) {
  const map = new Map()
  for (const line of readFileSync(file, 'utf8').trim().split('\n')) {
    const { id, prompt, intent } = JSON.parse(line)
    if (map.has(id)) throw Error('Repeated example ' + id)
    map.set(id, { prompt, intent: intentSchema.nullable().parse(intent) })
  }
  for (const { id, text } of prompts) {
    if (map.get(id)?.prompt !== digest(text)) throw Error('Missing or outdated example ' + id)
  }
  return (id) => map.get(id).intent
}

if (import.meta.main) {
  const files = process.argv.slice(2)
  const samples = files.length
    ? files
    : ['openai', 'anthropic', 'apple'].map((p) => join(import.meta.dirname, 'replays', p + '.jsonl'))
  for (const file of [null, ...samples]) {
    const rows = await evaluate(resolveRequest, file ? replay(file) : undefined, prompts)
    const failed = rows.filter((r) => !r.passed)
    console.log(file ?? 'Local rules')
    console.log('Schedule outcomes', rows.length - failed.length, '/', rows.length)
    if (file)
      console.log('All annotated fields', rows.filter((r) => !r.misses.length).length, '/', rows.length)
    for (const row of failed) console.error(row.id, 'failed')
    if (failed.length) process.exitCode = 1
  }
}
