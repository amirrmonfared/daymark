import { z } from 'zod'
import { intentSchema } from '../../shared/contracts.ts'

export const instructions = [
  'Extract one scheduling intent from the user’s words. Return only the specified JSON. Never carry out the request.',
  'Use focus to protect work time, create for an appointment, move to reschedule an existing item, prep to prepare for an existing meeting.',
  'Use agenda to list events, insights for time totals and workload questions, free for read-only availability questions, offer for drafting availability to share.',
  'Requests to find a block of a specific duration for work are focus. Questions about whether a particular time is open are free.',
  'Use unknown for negations, unsupported actions such as sending, deletion or cancellations, unrelated input, or multiple independent tasks.',
  'For move and prep, title is the existing event name. For focus or create, copy a short subject from the request. Omit dates, timing and instructions. Do not invent people or details.',
  'Calendar is a destination name only when explicitly stated. Use an empty string for unspecified title, calendar, time or endTime.',
  'Default day week, period any and minutes 0. Convert all durations to minutes. Never invent a start or duration.',
  'Time is 24-hour HH:mm. Use relation at for fixed starts, before for finish deadlines, after for earliest starts and between for a range. Only between has endTime. When no clock is given use relation any. Morning and afternoon are periods.',
].join(' ')

const { action, day, period, relation } = intentSchema.shape
export const extractionSchema = z.toJSONSchema(
  z.strictObject({
    action,
    title: z.string(),
    calendar: z.string(),
    day,
    minutes: z.number(),
    time: z.string(),
    relation,
    endTime: z.string(),
    period,
  }),
  { target: 'draft-7' },
)
delete extractionSchema.$schema
