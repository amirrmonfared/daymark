import { join } from 'node:path'
import { homedir } from 'node:os'
import { serve } from './http.ts'

process.umask(0o077)
const env = process.env
const app = await serve({
  dir: env.DAYMARK_DATA_DIR || join(homedir(), '.local', 'share', 'daymark'),
  owner: env.DAYMARK_OWNER || 'My calendar',
  zone: env.DAYMARK_ZONE || Intl.DateTimeFormat().resolvedOptions().timeZone,
  ownerPort: Number(env.DAYMARK_PORT || 4178),
  guestPort: Number(env.DAYMARK_GUEST_PORT || 4179),
  publicOrigin: env.DAYMARK_PUBLIC_ORIGIN,
  poll: true,
})
console.log('Daymark · private calendar ' + app.ownerOrigin)
console.log('Guest links · ' + (env.DAYMARK_PUBLIC_ORIGIN || app.guestOrigin))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void app.close())
