import type { z } from 'zod'
import { stateSchema, type Edit } from '../shared/calendar/schema.ts'
import {
  Failure,
  failureSchema,
  authorization,
  booked,
  done,
  guestPage,
  interpretation,
  type AppSetup,
  type ConnectInput,
  type BookingInput,
} from '../shared/contracts.ts'

export class ApiError extends Error {
  readonly code: z.infer<typeof failureSchema>['code']
  constructor(code: ApiError['code'], message: string) {
    super(message)
    this.code = code
  }
}
export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Daymark is unavailable.'
const headers = { 'x-daymark': '1', 'Content-Type': 'application/json' }

async function request<T>(path: string, schema: z.ZodType<T>, input?: unknown): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: input === undefined ? 'GET' : 'POST',
    headers,
    body: JSON.stringify(input),
    redirect: 'error',
  })
  const json: unknown = await response.json()
  if (!response.ok) {
    const result = failureSchema.safeParse(json)
    if (!result.success) throw new ApiError(Failure.Internal, 'Daymark is unavailable.')
    if (result.data.code === Failure.Unauthorized && path !== 'pair')
      window.dispatchEvent(new Event('daymark:locked'))
    throw new ApiError(result.data.code, result.data.error)
  }
  const output = schema.safeParse(json)
  if (!output.success)
    throw new ApiError(Failure.Internal, 'Unexpected response. Reload Daymark and try again.')
  return output.data
}
export const api = {
  state: () => request('state', stateSchema),
  edit: (input: Edit) => request('edit', stateSchema, input),
  undo: (version: number) => request('undo', stateSchema, { version }),
  sync: () => request('sync', stateSchema, {}),
  disconnect: (id: string, version: number) => request('disconnect', stateSchema, { id, version }),
  importCalendar: (id: string, text: string, version: number) =>
    request('import', stateSchema, { id, text, version }),
  configure: (input: AppSetup) => request('application', stateSchema, input),
  connect: (input: ConnectInput) => request('connect', authorization, input),
  interpret: (text: string, cloud?: string) => request('intent', interpretation, { text, cloud }),
  availability: (id: string) => request('book/' + encodeURIComponent(id), guestPage),
  book: (id: string, input: BookingInput) => request('book/' + encodeURIComponent(id), booked, input),
  pair: (code: string) => request('pair', done, { code }),
  logout: () => request('logout', done, {}),
}

export async function download(id: string) {
  const response = await fetch('/api/export?id=' + encodeURIComponent(id), {
    headers,
    redirect: 'error',
  })
  if (!response.ok) throw new Error('Unable to export. Check your calendar.')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(await response.blob())
  link.download = 'daymark.ics'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
