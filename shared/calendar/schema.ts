import { z } from 'zod'
export const Provider = { Local: 'local', Google: 'calendar', Microsoft: 'outlook' } as const
export const RemoteProvider = { Google: Provider.Google, Microsoft: Provider.Microsoft } as const
export type RemoteProvider = (typeof RemoteProvider)[keyof typeof RemoteProvider]
export const EventKind = {
  Focus: 'focus',
  Personal: 'personal',
  Meeting: 'meeting',
  Task: 'task',
} as const
export const Color = { Blue: 'blue', Mint: 'mint', Peach: 'peach', Sand: 'sand', Rose: 'rose' } as const
export const Icon = {
  ...Provider,
  Gmail: 'gmail',
  Meet: 'meet',
  Teams: 'teams',
  Zoom: 'zoom',
  Figma: 'figma',
  Linear: 'linear',
  Notion: 'notion',
  Slack: 'slack',
} as const
export const Limits = {
  accounts: 40,
  events: 30000,
  links: 100,
  history: 30,
  importEntries: 5000,
  mailPerAccount: 10,
  bookingDays: 14,
  noticeMinutes: 60,
  windowPastDays: 30,
  windowFutureDays: 90,
} as const
export const name = z.string().trim().min(1).max(200)
export const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)
const minute = z.int().min(0).max(1440)
export const accountSchema = z.object({
  id,
  name,
  address: z.string().max(320),
  provider: z.enum(Provider),
  tone: z.enum(Color),
  show: z.boolean(),
  checks: z.boolean(),
  online: z.boolean(),
  mirrorTo: z.array(id).max(40),
  inbox: z.boolean(),
  write: z.boolean().optional(),
  mailGranted: z.boolean().optional(),
  synced: z.string().optional(),
  issue: z.string().optional(),
})
export const entrySchema = z.object({
  id,
  title: name,
  day: z.int().min(-25571).max(109570),
  start: minute,
  duration: z.int().min(1).max(1440),
  account: id,
  kind: z.enum(EventKind),
  guests: z.array(z.string().max(520)).max(100),
  icon: z.enum(Icon).optional(),
  pinned: z.boolean().optional(),
  note: z.string().max(5000).optional(),
  place: z.string().max(300).optional(),
  link: id.optional(),
  external: z.boolean().optional(),
})
const link = z.object({
  id: z.uuid(),
  name,
  account: id,
  length: z.int().min(15).max(540),
  buffer: z.int().min(0).max(180),
  from: minute,
  until: minute,
  once: z.boolean(),
  active: z.boolean(),
})
export const Preference = { Any: 'any', Morning: 'morning', Afternoon: 'afternoon' } as const
export const planningHours = z
  .strictObject({
    start: minute,
    end: minute,
    buffer: z.int().min(0).max(60),
    preferred: z.enum(Preference),
  })
  .refine((value) => value.end - value.start >= 30)
export type PlanningHours = z.infer<typeof planningHours>
export const defaultHours: PlanningHours = {
  start: 540,
  end: 1080,
  buffer: 0,
  preferred: Preference.Any,
}
const editable = z.strictObject({
  owner: name.max(60),
  accounts: z.array(accountSchema).min(1).max(Limits.accounts),
  events: z.array(entrySchema).max(Limits.events),
  links: z.array(link).max(Limits.links),
  hours: planningHours.optional(),
  goal: z.int().min(60).max(1200),
  block: z.int().min(15).max(360),
  focusVisible: z.boolean(),
  archive: z.array(z.string().max(256)).max(4000),
})
const patch = editable.partial()
export const editInput = z.strictObject({
  version: z.int(),
  label: name,
  detail: z.string().max(10000),
  patch,
})
export type Edit = z.infer<typeof editInput>

const message = z.object({
  id,
  via: id,
  sender: z.string(),
  email: z.string(),
  subject: z.string(),
  title: z.string(),
  body: z.string(),
  day: z.int(),
  start: minute,
  duration: minute,
})
const receipt = z.object({ label: name, detail: z.string(), at: z.iso.datetime() })
export const snapshotSchema = editable.extend({
  owner: name,
  zone: z.string().min(1),
  messages: z.array(message),
})
export const storedSchedule = z.object({
  snapshot: snapshotSchema,
  before: snapshotSchema.optional(),
  history: z.array(receipt),
})
export const stateSchema = snapshotSchema.extend({
  version: z.int().positive(),
  history: z.array(receipt),
  canUndo: z.boolean(),
  capabilities: z.object({
    paired: z.boolean(),
    ownerOrigin: z.url(),
    managed: z.array(z.enum(RemoteProvider)),
    google: z.boolean(),
    microsoft: z.boolean(),
    ai: z.string(),
    remoteAI: z.boolean(),
    guest: z.url({ protocol: /^https?$/ }),
    localOnly: z.boolean(),
  }),
})
export type Brand = NonNullable<Entry['icon']>
export type Entry = z.infer<typeof entrySchema>
export type Account = z.infer<typeof accountSchema>
export type LinkSpec = z.infer<typeof link>
export type Snapshot = z.infer<typeof snapshotSchema>
export type Data = z.infer<typeof stateSchema>
export type Receipt = z.infer<typeof receipt>
export type Message = z.infer<typeof message>
export type Patch = z.infer<typeof patch>
export type State = z.infer<typeof storedSchedule> & { version: number }
