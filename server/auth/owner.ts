import type { IncomingMessage, ServerResponse } from 'node:http'
import { pairing } from '../../shared/contracts.ts'
import { sessionSeconds } from '../storage/sessions.ts'
import { check } from '../problem.ts'
import { Access } from '../config.ts'
import { rateLimit } from '../http/request.ts'

interface Sessions {
  redeem(code: string): string | undefined
  identify(token: string): string | undefined
  revoke(session: string): void
}

export function ownerAccess(mode: (typeof Access)[keyof typeof Access], sessions: Sessions) {
  const rate = rateLimit(12)
  const paired = mode === Access.Paired
  const cookie = 'daymark_owner'
  function set(res: ServerResponse, token: string, seconds: number) {
    res.setHeader(
      'Set-Cookie',
      cookie + '=' + token + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + seconds,
    )
  }
  function login(input: unknown, res: ServerResponse) {
    rate()
    check(paired, 'Browser pairing is disabled.', 403)
    const { code } = pairing.parse(input)
    const token = sessions.redeem(code)
    check(token, 'Request a new pairing code and try again.', 401)
    set(res, token, sessionSeconds)
  }
  function requireOwner(req: IncomingMessage) {
    if (!paired) return 'local'
    const value = req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookie + '='))
      ?.slice(cookie.length + 1)
    const id = value && sessions.identify(value)
    check(id, 'Pair this browser to open Daymark.', 401)
    return id
  }
  function logout(res: ServerResponse, id: string) {
    sessions.revoke(id)
    set(res, '', 0)
  }
  return { paired, login, requireOwner, logout }
}
