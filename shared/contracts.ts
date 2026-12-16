import { z } from 'zod'
import { RemoteProvider, id } from './calendar/schema.ts'
export const Failure = {
  Invalid: 'invalid_input',
  Unauthorized: 'pairing_required',
  Forbidden: 'access_denied',
  Missing: 'not_found',
  Conflict: 'conflict',
  Limit: 'rate_limited',
  Upstream: 'provider_error',
  Unavailable: 'unavailable',
  Internal: 'internal_error',
} as const
export const failureSchema = z.object({ code: z.enum(Failure), error: z.string() })
export const connectInput = z.strictObject({
  provider: z.enum(RemoteProvider),
  mail: z.boolean(),
  write: z.boolean(),
})
export const authorization = z.object({
  url: z.url({ protocol: /^https$/, hostname: /^(accounts\.google\.com|login\.microsoftonline\.com)$/ }),
})
export const undoInput = z.strictObject({ version: z.int().positive() })
export const disconnectInput = undoInput.extend({ id })
export const importInput = disconnectInput.extend({ text: z.string().max(4_000_000) })
export const guestPage = z.strictObject({
  title: z.string(),
  length: z.int().positive(),
  owner: z.string(),
  zone: z.string(),
  rules: z.string().length(64),
  slots: z.array(z.iso.datetime()),
})
export const booked = z.strictObject({ id: z.uuid() })
export const intentInput = z.strictObject({
  text: z.string().trim().min(1).max(800),
  cloud: z.enum(['OpenAI', 'Anthropic']).optional(),
})
export const booking = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(70)
    .refine((value) => Array.from(value).every((c) => c.charCodeAt(0) >= 32)),
  email: z.email().max(254),
  start: z.iso.datetime(),
  rules: z.string().length(64),
})
export const Action = {
  Focus: 'focus',
  Create: 'create',
  Move: 'move',
  Prep: 'prep',
  Agenda: 'agenda',
  Offer: 'offer',
  Insights: 'insights',
  Free: 'free',
  Unknown: 'unknown',
} as const
export const Relation = {
  At: 'at',
  After: 'after',
  Before: 'before',
  Between: 'between',
  Any: 'any',
} as const
const modelClock = z.string().regex(/^(?:([01]\d|2[0-3]):[0-5]\d)?$/)
export const intentSchema = z.strictObject({
  action: z.enum(Action),
  title: z.string().trim().max(200),
  calendar: z.string().trim().max(200),
  minutes: z.int().min(0).max(540),
  day: z.enum([
    'today',
    'tomorrow',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    'sunday',
    'week',
    'next week',
  ]),
  period: z.enum(['morning', 'afternoon', 'any']),
  time: modelClock,
  relation: z.enum(Relation),
  endTime: modelClock,
})
export type Intent = z.infer<typeof intentSchema>

export const interpretation = z.object({ intent: intentSchema.nullable() })
export type BookingPage = z.infer<typeof guestPage>
export type BookingInput = z.infer<typeof booking>
export const appSetup = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('save'),
    provider: z.enum(RemoteProvider),
    clientId: z.string().trim().min(1).max(512),
    clientSecret: z.string().trim().min(1).max(4096),
  }),
  z.strictObject({ action: z.literal('remove'), provider: z.enum(RemoteProvider) }),
])
export type AppSetup = z.infer<typeof appSetup>
export type ConnectInput = z.infer<typeof connectInput>
export const pairing = z.strictObject({ code: z.string().trim().min(1).max(64) })
export const done = z.strictObject({ ok: z.literal(true) })
