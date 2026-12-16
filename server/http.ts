import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { booking } from '../shared/contracts.ts'
import { Store } from './storage/store.ts'
import { Access } from './config.ts'
import { bookings } from './calendar/booking.ts'
import { calendarQueue } from './calendar/queue.ts'
import { connections } from './integrations/connections.ts'
import { sync } from './integrations/sync.ts'
import { check } from './problem.ts'
import { interpreter } from './intent.ts'
import { ownerAccess } from './auth/owner.ts'
import { ownerRoutes } from './http/owner.ts'
import { body, headers, localURL, rateLimit, respondError } from './http/request.ts'

function bind(server: Server, port: number): Promise<string> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject)
      const address = server.address()
      if (!address || typeof address === 'string') return reject(Error('Invalid listener'))
      resolve('http://127.0.0.1:' + address.port)
    })
  })
}
type Routes = (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<unknown>
type Listener = { server: Server; origin: string; routes: Routes }
function listen(target: Listener, guest: boolean, publicOrigin?: string) {
  const origins = [target.origin, target.origin.replace('127.0.0.1', 'localhost')]
  if (guest && publicOrigin) origins.push(publicOrigin)
  const html = readFileSync('dist/index.html')
  const js = readFileSync('dist/app.js')
  target.server.on('request', async (req, res) => {
    headers(res)
    try {
      const url = localURL(req, origins)
      const path = url.pathname
      const page = guest ? /^\/book\/[a-f0-9-]{36}$/.test(path) : path === '/'
      if (req.method === 'GET' && (page || path === '/app.js')) {
        res.setHeader(
          'Content-Type',
          page ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
        )
        res.end(page ? html : js)
        return
      }
      check(req.method === 'GET' || req.method === 'POST', 'Unsupported method.', 405)
      const callback = !guest && req.method === 'GET' && path.startsWith('/oauth/')
      check(callback || req.headers['x-daymark'] === '1', 'Use the Daymark client.', 403)
      const result = await target.routes(req, res, url)
      if (!res.writableEnded) res.end(JSON.stringify(result))
    } catch (error) {
      respondError(res, error)
    }
  })
}
function guestRoutes(
  book: ReturnType<typeof bookings>,
  queue: ReturnType<typeof calendarQueue>,
): Routes {
  const requests = rateLimit(180)
  const writes = rateLimit(15)
  return async (req, _res, url) => {
    check(url.pathname.startsWith('/api/book/'), 'Page not found.', 404)
    requests()
    const id = z.uuid().parse(url.pathname.slice('/api/book/'.length))
    if (req.method === 'GET') return queue.run(() => book(id))
    writes()
    const input = booking.parse(await body(req))
    return queue.run(() => book(id, input))
  }
}
type Options = {
  dir: string
  owner: string
  zone: string
  ownerPort: number
  guestPort: number
  publicOrigin?: string
  poll?: boolean
  access?: (typeof Access)[keyof typeof Access]
  transport?: typeof fetch
  env?: NodeJS.ProcessEnv
  clock?: () => Date
}
export async function serve(options: Options) {
  const { dir, owner, zone, publicOrigin, transport, env, clock } = options
  if (publicOrigin)
    check(
      new URL(publicOrigin).origin === publicOrigin && publicOrigin.startsWith('https://'),
      'Use a bare HTTPS origin without a trailing slash.',
    )
  const store = new Store(dir, owner, zone)
  const providers = connections({
    store,
    transport,
    env,
    now: clock ? () => clock().valueOf() : undefined,
  })
  const access = ownerAccess(options.access ?? Access.Paired, store.sessions)
  const refresh = () => sync({ store, open: providers.open, now: clock })
  const queue = calendarQueue(!!options.poll, refresh)
  const privateServer = createServer({ requestTimeout: 30000, headersTimeout: 10000 })
  const publicServer = createServer({ requestTimeout: 15000, headersTimeout: 10000 })
  async function close() {
    await Promise.all(
      [privateServer, publicServer]
        .filter((s) => s.listening)
        .map((s) => new Promise<void>((resolve) => s.close(() => resolve()))),
    )
    await queue.close()
    store.close()
  }
  try {
    const ownerOrigin = await bind(privateServer, options.ownerPort)
    const guestOrigin = await bind(publicServer, options.guestPort)
    const ownerHandler = ownerRoutes({
      store,
      planner: interpreter(env ?? process.env, transport),
      providers,
      access,
      queue,
      refresh,
      ownerOrigin,
      guest: publicOrigin || guestOrigin,
      localOnly: !publicOrigin,
    })
    const guestHandler = guestRoutes(
      bookings({ store, refresh, clock, afterChange: queue.afterChange }),
      queue,
    )
    listen({ server: privateServer, origin: ownerOrigin, routes: ownerHandler }, false)
    listen({ server: publicServer, origin: guestOrigin, routes: guestHandler }, true, publicOrigin)
    return { ownerOrigin, guestOrigin, close }
  } catch (error) {
    await close()
    throw error
  }
}
