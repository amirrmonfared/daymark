import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import { Failure } from '../../shared/contracts.ts'
import { check, Problem } from '../problem.ts'

export function rateLimit(limit: number) {
  let reset = 0,
    count = 0
  return () => {
    const now = Date.now()
    if (now >= reset) {
      count = 0
      reset = now + 60000
    }
    check(++count <= limit, 'Too many requests. Try again shortly.', 429)
  }
}
export async function body(req: IncomingMessage, limit = 4096): Promise<unknown> {
  check(req.headers['content-type']?.split(';')[0] === 'application/json', 'Use JSON.', 415)
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const part of req) {
    bytes += part.length
    check(bytes <= limit, 'Request too large.', 413)
    chunks.push(part)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new Problem('Invalid JSON.')
  }
}
export function localURL(req: IncomingMessage, origins: string[]) {
  const base = origins.find((origin) => new URL(origin).host === req.headers.host)
  check(
    base && (!req.headers.origin || req.headers.origin === base),
    'Unrecognized host or origin.',
    403,
  )
  const path = req.url ?? ''
  check(path.startsWith('/') && !path.startsWith('//'), 'Invalid path.')
  const url = new URL(path, base)
  check(url.origin === base, 'Invalid origin.', 403)
  return url
}
export function headers(res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  )
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
}
const codes: Partial<Record<number, (typeof Failure)[keyof typeof Failure]>> = {
  401: Failure.Unauthorized,
  403: Failure.Forbidden,
  404: Failure.Missing,
  409: Failure.Conflict,
  429: Failure.Limit,
  502: Failure.Upstream,
  503: Failure.Unavailable,
}
export function respondError(res: ServerResponse, thrown: unknown) {
  if (res.writableEnded || res.destroyed) return
  const status = thrown instanceof Problem ? thrown.status : thrown instanceof z.ZodError ? 400 : 500
  const error =
    thrown instanceof Problem
      ? thrown.message
      : status === 400
        ? 'Check the supplied fields.'
        : 'Could not complete the request.'
  const code = codes[status] ?? (status >= 500 ? Failure.Internal : Failure.Invalid)
  res.statusCode = status
  res.end(JSON.stringify({ code, error }))
}
