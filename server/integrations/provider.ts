import { createHash } from 'node:crypto'
import { z } from 'zod'
import { Limits, type RemoteProvider } from '../../shared/calendar/schema.ts'
import { check, Problem } from '../problem.ts'

export type Access = { write: boolean; mail: boolean }
export type CalendarWindow = { from: string; until: string; zone: string }
export type RemoteEvent = { id: string; title: string; start: string; end: string; owner?: string }
export type MailPreview = { id: string; subject: string; sender: string; email: string; body: string }
export type Publication = { account: string; start: string; end: string; title: string } & (
  { type: 'create'; operation: string } | { type: 'update'; remote: string }
)
export interface CalendarClient {
  identity(): Promise<string>
  events(range: CalendarWindow): Promise<RemoteEvent[]>
  inbox(): Promise<MailPreview[]>
  publish(event: Publication): Promise<string>
  remove(remote: string): Promise<void>
}
export type Transport = typeof fetch
export interface Platform {
  id: RemoteProvider
  authorize: string
  token: string
  permissions(access: Access): string[]
  params: Record<string, string>
  open(transport: Transport, token: string): CalendarClient
}

export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
export const remoteId = z.object({ id: z.string().min(1) })
export const maxPages = 100
export function authorizedRequest({
  transport,
  token,
  origins,
  headers,
}: {
  transport: Transport
  token: string
  origins: readonly string[]
  headers?: Record<string, string>
}) {
  return async function request(url: string, method = 'GET', body?: unknown): Promise<unknown> {
    const endpoint = new URL(url)
    check(
      origins.includes(endpoint.origin) && !endpoint.username && !endpoint.password,
      'Unexpected provider endpoint.',
      502,
    )
    const response = await transport(url, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    })
    if (method === 'DELETE' && (response.ok || response.status === 404 || response.status === 410))
      return undefined
    if (method === 'POST' && response.status === 409)
      throw new Problem('Calendar item already exists.', 409)
    check(response.ok, 'Could not sync this account. Retry or reconnect.', 502)
    return response.json()
  }
}
export function normalizeMail(input: MailPreview): MailPreview {
  return {
    ...input,
    sender: (input.sender || input.email).trim().slice(0, 200),
    subject: (input.subject.trim() || 'No subject').slice(0, 200),
    body: input.body.slice(0, 350),
  }
}
export function checkPage(page: number, count: number) {
  check(page < maxPages && count <= Limits.events, 'Calendar exceeds the sync limit.', 502)
}
