import { join } from 'node:path'
import { homedir } from 'node:os'
import { z } from 'zod'
import { check } from './problem.ts'

export const Access = { Paired: 'paired', Local: 'local' } as const
const port = z.coerce.number().int().min(1).max(65535)
export const dataDir = (env: NodeJS.ProcessEnv) =>
  env.DAYMARK_DATA_DIR || join(homedir(), '.local', 'share', 'daymark')
export function configuration(env: NodeJS.ProcessEnv) {
  const ownerPort = port.parse(env.DAYMARK_PORT || 4178)
  const guestPort = port.parse(env.DAYMARK_GUEST_PORT || 4179)
  check(ownerPort !== guestPort, 'Choose different owner and guest ports.')
  const zone = env.DAYMARK_ZONE || Intl.DateTimeFormat().resolvedOptions().timeZone
  new Intl.DateTimeFormat('en', { timeZone: zone })
  return {
    dir: dataDir(env),
    owner: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .parse(env.DAYMARK_OWNER || 'My calendar'),
    zone,
    ownerPort,
    guestPort,
    publicOrigin: env.DAYMARK_PUBLIC_ORIGIN,
    access: z.enum(Access).parse(env.DAYMARK_ACCESS || Access.Paired),
    poll: true,
  }
}
