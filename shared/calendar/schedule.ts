import { Color, type Entry, type Snapshot, EventKind, Provider } from './schema.ts'
export type Change = { before?: Entry; after: Entry } | { before: Entry; after?: never }
export type Choice = { label: string; why: string; changes: Change[] }
export type SlotSpec = {
  days: number[]
  title: string
  kind: Entry['kind']
  account: string
  length: number
  entry?: Entry
  from?: number
  until?: number
  exact?: number
}
export type Plan = {
  slot?: SlotSpec
  reason?: string
  weekly?: { target: number; scheduled: number }

  title: string
  options: Choice[]
  request?: string
  fromPrompt?: string
  revision: string
}
export const uid = () => crypto.randomUUID()
export function mainAccount(s: Snapshot, id: string) {
  const account = s.accounts.find((a) => a.id === id)
  if (!account) throw new Error('Unknown calendar.')
  return account
}
export const visible = (s: Snapshot, e: Entry) =>
  mainAccount(s, e.account).show && (e.kind !== EventKind.Focus || s.focusVisible)
export const focusTotal = (s: Snapshot, days: number[]) =>
  s.events.reduce(
    (sum, e) => sum + (e.kind === EventKind.Focus && days.includes(e.day) ? e.duration : 0),
    0,
  )
export const alerts = (s: Snapshot) =>
  s.messages.filter((m) => mainAccount(s, m.via).inbox && !s.archive.includes(m.id))
export const revision = (s: Snapshot) =>
  JSON.stringify([
    s.events,
    s.accounts.map(({ show, synced, ...a }) => a),
    s.archive,
    s.links,
    s.hours,
    s.goal,
    s.block,
  ])
export function initial(
  owner = 'My calendar',
  tz = Intl.DateTimeFormat().resolvedOptions().timeZone,
): Snapshot {
  return {
    owner,
    zone: tz,
    accounts: [
      {
        id: 'work',
        name: 'Work',
        address: 'Local calendar',
        provider: Provider.Local,
        tone: Color.Blue,
        show: true,
        checks: true,
        online: true,
        mirrorTo: [],
        inbox: false,
      },
      {
        id: 'home',
        name: 'Personal',
        address: 'Local calendar',
        provider: Provider.Local,
        tone: Color.Peach,
        show: true,
        checks: true,
        online: true,
        mirrorTo: ['work'],
        inbox: false,
      },
    ],
    focusVisible: true,
    goal: 600,
    block: 90,
    events: [],
    links: [],
    archive: [],
    messages: [],
  }
}

export function project(s: Snapshot, destination: string) {
  const sources = s.accounts.filter((a) => a.mirrorTo.includes(destination))
  return s.events
    .filter((e) => sources.some((a) => a.id === e.account))
    .map((e) => ({
      day: e.day,
      start: e.start,
      duration: e.duration,
      title: 'Busy',
    }))
}

export function selectedChoice(plan: Plan | undefined, index: number, excluded: ReadonlySet<string>) {
  const option = plan?.options[index]
  if (!option || !plan?.weekly || !excluded.size) return option
  return { ...option, changes: option.changes.filter((c) => !c.after || !excluded.has(c.after.id)) }
}
