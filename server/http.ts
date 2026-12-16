import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { check, Store, Problem, type State } from './store.ts'
import {
  bookable,
  today,
  tick,
  uid,
  when,
  unavailable,
  type Entry,
  type LinkSpec,
  type Snapshot,
} from '../src/model.ts'
import { instant } from './time.ts'
import { Connections, configured, sync } from './providers.ts'
import { readImport } from './import.ts'
import { exportCalendar } from './ical.ts'
import { engine, interpret } from './intent.ts'

const version = z.int().positive()
const booking = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(70)
    .regex(/^[^\x00-\x1F]+$/),
  email: z.email().max(254),
  start: z.iso.datetime(),
  rules: z.string().length(64),
})
async function body(req: IncomingMessage, limit = 8_000_000) {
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
function linkFor(s: Snapshot, id: string) {
  const l = s.links.find((l) => l.id === id)
  check(
    l?.active && !(l.once && s.events.some((e) => e.link === id)),
    'This link is no longer available.',
    404,
  )
  check(!unavailable(s, l.account), 'Scheduling is temporarily unavailable.', 503)
  return l
}
function availability(s: Snapshot, l: LinkSpec) {
  const times = new Map<string, { day: number; start: number }>()
  for (let day = today; day < today + 14; day++) {
    for (const start of bookable(s, l, day)) {
      try {
        instant(s.zone, day, start + l.length)
        times.set(instant(s.zone, day, start), { day, start })
      } catch {
        /* Skip a civil time that can't be represented uniquely. */
      }
    }
  }
  const rules = createHash('sha256')
    .update(JSON.stringify([s.owner, l, s.zone]))
    .digest('hex')
  return {
    times,
    info: {
      owner: s.owner,
      title: l.name,
      length: l.length,
      zone: s.zone,
      rules,
      slots: Array.from(times.keys()),
    },
  }
}

function bind(server: Server, port: number): Promise<string> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') return reject(Error('Invalid listener'))
      resolve('http://127.0.0.1:' + address.port)
    })
  })
}
type Options = {
  dir: string
  owner: string
  zone: string
  ownerPort: number
  guestPort: number
  publicOrigin?: string
  poll?: boolean
}
export async function serve(options: Options) {
  const { dir, owner, zone, publicOrigin } = options
  if (publicOrigin)
    check(
      new URL(publicOrigin).origin === publicOrigin && publicOrigin.startsWith('https://'),
      'Use a bare HTTPS origin without a trailing slash.',
    )
  tick(zone)
  const db = new Store(dir, owner, zone)
  const currentZone = db.read().snapshot.zone
  tick(currentZone)
  const html = readFileSync('dist/index.html')
  const js = readFileSync('dist/app.js')
  const connectors = new Connections()
  let refreshing: Promise<State> | undefined
  let retry: NodeJS.Timeout | undefined
  function refresh() {
    tick(currentZone)
    refreshing ??= sync(db).finally(() => {
      refreshing = undefined
    })
    return refreshing
  }
  function afterChange() {
    if (!options.poll) return
    clearTimeout(retry)
    retry = setTimeout(
      () => void refresh().catch(() => console.warn('Sync failed. Retrying on next poll.')),
      3000,
    )
  }
  function state(p: State) {
    return {
      ...p.snapshot,
      version: p.version,
      history: p.history,
      canUndo: !!p.before,
      capabilities: {
        google: configured('calendar'),
        microsoft: configured('outlook'),
        ai: engine,
        guest: publicOrigin || guestOrigin,
        localOnly: !publicOrigin,
      },
    }
  }
  let minute = 0,
    requests = 0,
    writes = 0
  async function guest(req: IncomingMessage, url: URL) {
    if (Date.now() > minute) {
      requests = 0
      writes = 0
      minute = Date.now() + 60000
    }
    check(++requests <= 180, 'Too many requests. Try again shortly.', 429)
    const id = z.uuid().parse(url.pathname.slice('/api/book/'.length))
    let p = db.read()
    linkFor(p.snapshot, id)
    const post = req.method === 'POST'
    if (post) check(++writes <= 15, 'Too many requests. Try again shortly.', 429)
    const input = post ? booking.parse(await body(req, 4096)) : null
    p = db.read()
    if (
      p.snapshot.accounts.some(
        (a) =>
          a.provider !== 'local' &&
          (!a.synced || Date.now() - Date.parse(a.synced) > (post ? 0 : 90000)),
      )
    )
      await refresh()
    tick(currentZone)
    p = db.read()
    const s = p.snapshot
    const l = linkFor(s, id)
    const { info, times } = availability(s, l)
    if (!input) return info
    const t = times.get(input.start)
    check(t && info.rules === input.rules, 'This time or link changed. Refresh and choose again.', 409)
    const entry: Entry = {
      ...t,
      id: uid(),
      title: (l.name + ' · ' + input.name).slice(0, 200),
      account: l.account,
      duration: l.length,
      guests: [input.name + ' (' + input.email + ')'],
      kind: 'meeting',
      link: id,
      pinned: true,
    }
    db.write(
      p,
      {
        ...s,
        events: s.events.concat(entry),
        links: s.links.map((x) => (x.id === id && x.once ? { ...x, active: false } : x)),
      },
      'Booking received',
      entry.title + ' · ' + when(entry),
      false,
    )
    afterChange()
    return { id: entry.id }
  }
  async function ownerApi(req: IncomingMessage, url: URL, res: ServerResponse) {
    const path = url.pathname
    if (path === '/api/state' && req.method === 'GET') return state(db.read())
    if (path === '/api/export' && req.method === 'GET') {
      const ics = exportCalendar(db.read().snapshot, url.searchParams.get('id') || '')
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="daymark.ics"')
      res.end(ics)
      return
    }
    check(req.method === 'POST', 'Unknown endpoint.', 404)
    const input = await body(req)
    if (path === '/api/intent') return interpret(input)
    if (path === '/api/sync') return state(await refresh())
    if (path === '/api/connect') return connectors.begin(input, ownerOrigin)
    if (refreshing) await refreshing
    let p: State
    if (path === '/api/edit') p = db.edit(input)
    else if (path === '/api/undo') p = db.undo(version.parse(input?.version))
    else if (path === '/api/disconnect')
      p = db.remove(z.string().parse(input?.id), version.parse(input?.version))
    else if (path === '/api/import') {
      const arg = z.object({ id: z.string(), version, text: z.string().max(4_000_000) }).parse(input)
      const entries = await readImport(arg.text, arg.id, db.read().snapshot)
      if (refreshing) await refreshing
      p = db.append(entries, arg.version)
    } else throw new Problem('Unknown endpoint.', 404)
    afterChange()
    return state(p)
  }
  function server(personal: boolean) {
    return createServer(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('X-Frame-Options', 'DENY')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      )
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      try {
        tick(currentZone)
        const origin = personal ? ownerOrigin : guestOrigin
        const origins = [origin, origin.replace('127.0.0.1', 'localhost')]
        if (!personal && publicOrigin) origins.push(publicOrigin)
        const base = origins.find((o) => new URL(o).host === req.headers.host)
        check(
          base && (!req.headers.origin || req.headers.origin === base),
          'Unrecognized host or origin.',
          403,
        )
        check(req.url?.startsWith('/') && !req.url.startsWith('//'), 'Invalid path.')
        const url = new URL(req.url!, base)
        check(url.origin === base, 'Invalid origin.', 403)
        const path = url.pathname
        if (req.method === 'GET') {
          if ((personal && path === '/') || (!personal && /^\/book\/[a-f0-9-]{36}$/.test(path))) {
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            res.end(html)
            return
          }
          if (path === '/app.js') {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
            res.end(js)
            return
          }
          if (personal && path.startsWith('/oauth/')) {
            if (refreshing) await refreshing
            await connectors.finish(db, url)
            await refresh()
            res.writeHead(303, { Location: '/' })
            res.end()
            return
          }
        }
        check(req.method === 'GET' || req.method === 'POST', 'Unsupported method.', 405)
        check(req.headers['x-daymark'] === '1', 'Use the Daymark client.', 403)
        check(personal || path.startsWith('/api/book/'), 'Page not found.', 404)
        const result = personal ? await ownerApi(req, url, res) : await guest(req, url)
        if (!res.writableEnded) res.end(JSON.stringify(result))
      } catch (e) {
        const status = e instanceof Problem ? e.status : e instanceof z.ZodError ? 400 : 500
        const error =
          e instanceof Problem
            ? e.message
            : status === 400
              ? 'Check the supplied fields.'
              : 'Could not complete the request.'
        if (!res.writableEnded) {
          res.statusCode = status
          res.end(JSON.stringify({ error }))
        }
      }
    })
  }
  const privateServer = server(true),
    publicServer = server(false)
  const ownerOrigin = await bind(privateServer, options.ownerPort)
  const guestOrigin = await bind(publicServer, options.guestPort).catch((e) => {
    privateServer.close()
    db.db.close()
    throw e
  })
  const poll = options.poll ? setInterval(() => afterChange(), 180000) : undefined
  if (poll) afterChange()
  return {
    ownerOrigin,
    guestOrigin,
    async close() {
      clearInterval(poll)
      await Promise.all(
        [privateServer, publicServer].map(
          (s) => new Promise<void>((resolve) => s.close(() => resolve())),
        ),
      )
      clearTimeout(retry)
      await refreshing?.catch(() => {})
      db.db.close()
    },
  }
}
