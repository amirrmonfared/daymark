import type { IncomingMessage, ServerResponse } from 'node:http'
import { appSetup, disconnectInput, undoInput, importInput } from '../../shared/contracts.ts'
import { editInput, type Data, type State } from '../../shared/calendar/index.ts'
import { commands } from '../calendar/commands.ts'
import type { Store } from '../storage/store.ts'
import type { connections } from '../integrations/connections.ts'
import type { ownerAccess } from '../auth/owner.ts'
import type { calendarQueue } from '../calendar/queue.ts'
import { check, Problem } from '../problem.ts'
import type { interpreter } from '../intent.ts'
import { readImport } from '../import.ts'
import { exportCalendar } from '../ical.ts'
import { body } from './request.ts'

type Options = {
  planner: ReturnType<typeof interpreter>
  store: Store
  providers: ReturnType<typeof connections>
  access: ReturnType<typeof ownerAccess>
  queue: ReturnType<typeof calendarQueue>
  refresh: () => Promise<State>
  ownerOrigin: string
  guest: string
  localOnly: boolean
}
export function ownerRoutes({
  store,
  planner,
  providers,
  access,
  queue,
  refresh,
  ownerOrigin,
  guest,
  localOnly,
}: Options) {
  const calendar = commands(store)
  function state(record = store.read()): Data {
    return {
      ...record.snapshot,
      version: record.version,
      history: record.history,
      canUndo: !!record.before,
      capabilities: {
        ...providers.capabilities(),
        ai: planner.engine,
        remoteAI: planner.remoteAI,
        ownerOrigin,
        guest,
        localOnly,
        paired: access.paired,
      },
    }
  }
  async function mutate(path: string, input: unknown) {
    switch (path) {
      case '/api/edit':
        return calendar.edit(editInput.parse(input))
      case '/api/undo':
        return calendar.undo(undoInput.parse(input).version)
      case '/api/disconnect': {
        const { id, version } = disconnectInput.parse(input)
        return calendar.disconnect(id, version)
      }
      case '/api/import': {
        const { id, text, version } = importInput.parse(input)
        const entries = await readImport(text, id, store.read().snapshot)
        return calendar.append(entries, version)
      }
      default:
        throw new Problem('Unknown endpoint.', 404)
    }
  }
  return async function handle(req: IncomingMessage, res: ServerResponse, url: URL) {
    const path = url.pathname
    if (path === '/api/pair' && req.method === 'POST') {
      access.login(await body(req), res)
      return { ok: true }
    }
    const session = access.requireOwner(req)
    if (req.method === 'GET') {
      if (path === '/api/state') return state()
      if (path === '/api/export') {
        const ics = exportCalendar(store.read().snapshot, url.searchParams.get('id') || '')
        res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
        res.setHeader('Content-Disposition', 'attachment; filename="daymark.ics"')
        res.end(ics)
        return
      }
      if (path.startsWith('/oauth/')) {
        let location = '/'
        try {
          await queue.run(async () => {
            await providers.finish(url, session)
            await refresh()
          })
        } catch {
          location = '/#connection-failed'
        }
        res.writeHead(303, { Location: location })
        res.end()
        return
      }
      throw new Problem('Unknown endpoint.', 404)
    }
    check(req.method === 'POST', 'Unknown endpoint.', 404)
    if (path === '/api/logout') {
      access.logout(res, session)
      return { ok: true }
    }
    const input = await body(req, path === '/api/edit' || path === '/api/import' ? 8_000_000 : 16384)
    switch (path) {
      case '/api/intent':
        return planner.interpret(input)
      case '/api/sync':
        return state(await queue.run(refresh))
      case '/api/connect':
        return providers.begin(input, url.origin, session)
      case '/api/application':
        await queue.run(() => providers.configure(appSetup.parse(input)))
        return state()
    }
    const change = await queue.run(() => mutate(path, input))
    queue.afterChange()
    return state(change)
  }
}
