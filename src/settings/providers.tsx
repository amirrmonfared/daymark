import { useState } from 'react'
import { SwitchRow, Caption } from '../fields.tsx'
import {
  ChevronRight,
  Settings,
  ArrowLeft,
  KeyRound,
  Fingerprint,
  CornerDownRight,
  Mail,
  PenLine,
} from 'lucide-react'
import { RemoteProvider, Provider, type Data } from '../../shared/calendar/schema.ts'
import { Logo, Toggle, IconButton } from '../ui.tsx'
import { api } from '../api.ts'

type Props = {
  state: Data
  disabled: boolean
  accept: (data: Data) => void
  run: (action: () => Promise<void>) => Promise<void>
}
const providers = {
  [Provider.Google]: {
    name: 'Google Calendar',
    console: 'https://console.cloud.google.com/auth/clients',
    key: 'google',
    setup:
      'Enable the Calendar API and, for starred messages, the Gmail API. Create a Web application client.',
  },
  [Provider.Microsoft]: {
    name: 'Microsoft Outlook',
    console: 'https://entra.microsoft.com/',
    key: 'microsoft',
    setup:
      'Register a Web application with delegated User.Read, offline_access and Calendars.Read permissions. Add Calendars.ReadWrite or Mail.Read only when needed.',
  },
} as const satisfies Record<
  RemoteProvider,
  { name: string; console: string; key: 'google' | 'microsoft'; setup: string }
>
export function Providers({ state, disabled, accept, run }: Props) {
  const [mail, setMail] = useState(false)
  const [write, setWrite] = useState(false)
  const [selected, select] = useState<RemoteProvider>()
  const ready = (provider: RemoteProvider) => state.capabilities[providers[provider].key]
  if (selected) {
    const provider = providers[selected]
    const connected = state.accounts.some((a) => a.provider === selected)
    const redirect = location.origin + '/oauth/' + selected
    return (
      <form
        className="stack gap12"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          void run(async () => {
            const updated = await api.configure({
              provider: selected,
              action: 'save',
              clientId: String(form.get('clientId')),
              clientSecret: String(form.get('clientSecret')),
            })
            accept(updated)
            select(undefined)
          })
        }}
      >
        <button type="button" className="link" onClick={() => select(undefined)}>
          <ArrowLeft size={14} /> Providers
        </button>
        <h3 className="row">
          <Logo name={selected} size={22} /> Set up {provider.name}
        </h3>
        <small>
          {provider.setup}{' '}
          <a rel="noreferrer" target="_blank" href={provider.console}>
            Open provider console
          </a>
        </small>
        <label>
          <Caption icon={CornerDownRight}>Redirect URI</Caption>
          <input readOnly value={redirect} onFocus={(e) => e.target.select()} />
        </label>
        <label>
          <Caption icon={Fingerprint}>Client ID</Caption>
          <input
            name="clientId"
            required
            maxLength={512}
            disabled={connected}
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label>
          <Caption icon={KeyRound}>Client secret</Caption>
          <input
            name="clientSecret"
            required
            type="password"
            maxLength={4096}
            disabled={connected}
            autoComplete="new-password"
          />
        </label>
        <small>
          {connected
            ? 'Disconnect this provider’s accounts before changing the registration.'
            : 'Daymark encrypts the credentials on this computer. Saving does not connect an account.'}{' '}
          <a
            target="_blank"
            rel="noreferrer"
            href="https://github.com/amirrmonfared/daymark/blob/main/docs/connections.md"
          >
            Setup guide
          </a>
        </small>
        <button type="submit" className="btn primary" disabled={disabled || connected}>
          Save provider
        </button>
        {ready(selected) && !connected && (
          <button
            type="button"
            className="link"
            disabled={disabled}
            onClick={() =>
              run(async () => {
                accept(await api.configure({ provider: selected, action: 'remove' }))
                select(undefined)
              })
            }
          >
            Remove saved credentials
          </button>
        )}
      </form>
    )
  }
  return (
    <div className="stack gap12">
      <h3>Connect a calendar</h3>
      <small>
        Add multiple accounts. Each contributes its primary calendar. Start with read-only access.
      </small>
      {Object.values(RemoteProvider).map((id) => {
        const provider = providers[id]
        const configured = ready(id)
        return (
          <div className="row" key={id}>
            <button
              type="button"
              aria-label={(configured ? 'Connect ' : 'Set up ') + provider.name}
              className="provideroption row space"
              disabled={disabled}
              onClick={() => {
                if (!configured) return select(id)
                void run(async () => {
                  const { url } = await api.connect({ provider: id, mail, write })
                  location.assign(url)
                })
              }}
            >
              <Logo name={id} size={24} />
              <span className="column space">
                <b>{provider.name}</b>
                <small>
                  {id === Provider.Google ? 'Google Calendar and Gmail' : 'Outlook calendar and mail'}
                </small>
              </span>
              <span>{configured ? 'Connect' : 'Set up'}</span>
              <ChevronRight size={14} />
            </button>
            {configured && !state.capabilities.managed.includes(id) && (
              <IconButton
                label={'Configure ' + provider.name}
                disabled={disabled}
                onClick={() => select(id)}
              >
                <Settings size={16} />
              </IconButton>
            )}
          </div>
        )
      })}
      <div className="options">
        <SwitchRow icon={Mail} label="Include inbox" hint="Read starred Gmail or flagged Outlook mail.">
          <Toggle label="Include inbox" on={mail} act={() => setMail(!mail)} />
        </SwitchRow>
        <SwitchRow
          icon={PenLine}
          label="Allow calendar writes"
          hint="Publish Daymark events and selected Busy copies."
        >
          <Toggle label="Allow calendar writes" on={write} act={() => setWrite(!write)} />
        </SwitchRow>
      </div>
      {write && (
        <small>
          Daymark publishes the titles and times you create on this account and any enabled Busy copies.
          It never emails guests.
        </small>
      )}
    </div>
  )
}
