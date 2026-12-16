import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import {
  Color,
  Provider,
  RemoteProvider,
  Limits,
  type Account,
  type State,
  uid,
} from '../../shared/calendar/index.ts'
import { connectInput, type ConnectInput, type AppSetup } from '../../shared/contracts.ts'
import { check } from '../problem.ts'
import type { Credential, ClientCredentials } from '../storage/vault.ts'
import type { Commit } from '../calendar/commands.ts'
import { googleCalendar } from './google.ts'
import { microsoftOutlook } from './microsoft.ts'
import type { Platform, Transport } from './provider.ts'

const platforms: Record<RemoteProvider, Platform> = {
  [Provider.Google]: googleCalendar,
  [Provider.Microsoft]: microsoftOutlook,
}
interface AccountStore {
  read(): State
  connect(id: string, credential: Credential, change: Commit): State
  credentials: {
    token(id: string): Credential
    setToken(id: string, value: Credential): void
    application(provider: RemoteProvider): ClientCredentials | undefined
    saveApplication(provider: RemoteProvider, value: ClientCredentials): void
    forgetApplication(provider: RemoteProvider): void
  }
  copies: { list(id: string): readonly unknown[] }
}
type Pending = ConnectInput & { verifier: string; expires: number; redirect: string; session: string }
const tokens = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1).optional() })
const random = () => randomBytes(32).toString('base64url')
const ttl = 10 * 60 * 1000
type Dependencies = {
  store: AccountStore
  transport?: Transport
  env?: NodeJS.ProcessEnv
  now?: () => number
}

export function connections({
  store,
  transport = fetch,
  env = process.env,
  now = Date.now,
}: Dependencies) {
  const pending = new Map<string, Pending>()
  function environment(provider: RemoteProvider) {
    const prefix = provider === Provider.Google ? 'GOOGLE' : 'MICROSOFT'
    const clientId = env[prefix + '_CLIENT_ID']
    const clientSecret = env[prefix + '_CLIENT_SECRET']
    return clientId && clientSecret ? { clientId, clientSecret } : undefined
  }
  function credentials(provider: RemoteProvider) {
    return environment(provider) || store.credentials.application(provider)
  }
  function capabilities() {
    return {
      google: !!credentials(Provider.Google),
      microsoft: !!credentials(Provider.Microsoft),
      managed: Object.values(RemoteProvider).filter((p) => environment(p)),
    }
  }
  function configure(input: AppSetup) {
    const { provider } = input
    check(!environment(provider), 'This provider is managed by the server environment.', 409)
    check(
      !store.read().snapshot.accounts.some((a) => a.provider === provider),
      'Disconnect the accounts using this provider before changing its settings.',
      409,
    )
    for (const [key, req] of pending) if (req.provider === provider) pending.delete(key)
    if (input.action === 'remove') store.credentials.forgetApplication(provider)
    else
      store.credentials.saveApplication(provider, {
        clientId: input.clientId,
        clientSecret: input.clientSecret,
      })
  }
  function requireApp(provider: RemoteProvider) {
    const app = credentials(provider)
    check(app, 'Set up this provider in Calendars & sync.')
    return app
  }
  async function exchange(provider: RemoteProvider, grant: Record<string, string>) {
    const { clientId, clientSecret } = requireApp(provider)
    const response = await transport(platforms[provider].token, {
      method: 'POST',
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...grant }),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    })
    check(response.ok, 'Provider authorization failed. Check your app settings and reconnect.', 502)
    return tokens.parse(await response.json())
  }
  function begin(body: unknown, origin: string, session: string) {
    const input = connectInput.parse(body)
    const platform = platforms[input.provider]
    const { clientId } = requireApp(input.provider)
    const redirect = origin + '/oauth/' + platform.id
    const verifier = random(),
      state = random()
    for (const [key, req] of pending) if (req.expires <= now()) pending.delete(key)
    check(pending.size < 32, 'Finish an open connection or try again later.', 429)
    pending.set(state, { ...input, redirect, verifier, expires: now() + ttl, session })
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirect,
      response_type: 'code',
      scope: platform.permissions(input).join(' '),
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      ...platform.params,
    })
    return { url: platform.authorize + '?' + query }
  }
  async function finish(url: URL, session: string) {
    const state = url.searchParams.get('state') || ''
    const req = pending.get(state)
    const code = url.searchParams.get('code')
    check(
      req &&
        req.expires > now() &&
        req.session === session &&
        req.redirect === url.origin + url.pathname,
      'Authorization expired or cancelled. Try connecting again.',
    )
    pending.delete(state)
    check(code && !url.searchParams.has('error'), 'Authorization cancelled. Try connecting again.')
    const grant = await exchange(req.provider, {
      code,
      grant_type: 'authorization_code',
      code_verifier: req.verifier,
      redirect_uri: req.redirect,
    })
    check(grant.refresh_token, 'No offline access granted. Reauthorize this account.')
    const address = await platforms[req.provider].open(transport, grant.access_token).identity()
    const previous = store.read()
    const { accounts, messages } = previous.snapshot
    const old = accounts.find(
      (a) => a.provider === req.provider && a.address.toLowerCase() === address.toLowerCase(),
    )
    check(old || accounts.length < Limits.accounts, 'Calendar limit reached.')
    if (old?.write && !req.write)
      check(
        !store.copies.list(old.id).length,
        'Remove published copies before downgrading write access.',
      )
    const account = connectedAccount(req, address, old)
    const next = accounts
      .filter((a) => a.id !== account.id)
      .map((a) => (req.write ? a : { ...a, mirrorTo: a.mirrorTo.filter((id) => id !== account.id) }))
      .concat(account)
    const snapshot = {
      ...previous.snapshot,
      accounts: next,
      messages: messages.filter((m) => m.via !== account.id),
    }
    store.connect(
      account.id,
      { address, provider: req.provider, refresh: grant.refresh_token },
      { previous, snapshot, label: 'Account connected', detail: address },
    )
  }
  async function open(account: Account) {
    const saved = store.credentials.token(account.id)
    check(
      account.provider === saved.provider && account.address === saved.address,
      'Reconnect the selected account.',
      409,
    )
    const grant = await exchange(saved.provider, {
      grant_type: 'refresh_token',
      refresh_token: saved.refresh,
    })
    if (grant.refresh_token)
      store.credentials.setToken(account.id, { ...saved, refresh: grant.refresh_token })
    return platforms[saved.provider].open(transport, grant.access_token)
  }
  return { capabilities, configure, begin, finish, open }
}
function connectedAccount(input: ConnectInput, address: string, old?: Account): Account {
  return {
    id: old?.id || uid(),
    name: old?.name || address.split('@')[0],
    address,
    provider: input.provider,
    tone: old?.tone || Color.Mint,
    online: false,
    checks: old?.checks ?? true,
    show: old?.show ?? true,
    mirrorTo: old?.mirrorTo || [],
    write: input.write,
    inbox: input.mail,
    mailGranted: input.mail,
  }
}
