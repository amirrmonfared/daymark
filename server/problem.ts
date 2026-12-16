export class Problem extends Error {
  readonly status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

export function check(ok: unknown, reason: string, status = 400): asserts ok {
  if (!ok) throw new Problem(reason, status)
}
