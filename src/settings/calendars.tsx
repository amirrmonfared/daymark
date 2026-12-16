import { api, download, messageOf } from '../api.ts'
import { useState } from 'react'
import { Caption, SwitchRow } from '../fields.tsx'
import {
  Plus,
  ChevronRight,
  LockKeyhole,
  CalendarSync,
  UserRound,
  LogOut,
  RefreshCw,
  Palette,
  Check,
  CalendarDays,
  Eye,
  CalendarCheck,
  Mail,
  Download,
  CalendarPlus,
  Upload,
  CloudOff,
  Globe2,
  Bot,
  Unplug,
} from 'lucide-react'
import { type Account, type Data, Provider, Color, uid } from '../../shared/calendar/index.ts'
import { Logo, Toggle, Modal, IconButton } from '../ui.tsx'

import type { Common } from './types.ts'
import { Providers } from './providers.tsx'
export function SyncSettings({
  s,
  close,
  save,
  start,
  accept,
  issue,
}: Common & { s: Data; issue?: string; start?: string; accept: (data: Data) => void }) {
  const [selected, pick] = useState(start || 'work')
  const [accounts, setAccounts] = useState(s.accounts)
  const [owner, setOwner] = useState(s.owner)
  const [error, setError] = useState(issue ?? '')
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const a = accounts.find((a) => a.id === selected)
  const set = (p: Partial<Account>) =>
    setAccounts(accounts.map((x) => (x.id === selected ? { ...x, ...p } : x)))
  const run = async (action: () => Promise<void>) => {
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  async function update(request: Promise<Data>) {
    const next = await request
    accept(next)
    setAccounts(next.accounts)
    setOwner(next.owner)
  }
  const dirty = JSON.stringify(accounts) !== JSON.stringify(s.accounts) || s.owner !== owner
  const toggle = (label: string, on: boolean, act: () => void) => (
    <div className="settingrow row">
      <span className="space">{label}</span>
      <Toggle label={label} on={on} act={act} />
    </div>
  )
  return (
    <Modal icon={<CalendarSync />} title="Calendars & sync" wide close={close}>
      <div className="settings">
        <nav className="accountlist" aria-label="Calendars">
          <div className="eyebrow">Calendars · {accounts.length}</div>
          {accounts.map((x) => (
            <button
              type="button"
              key={x.id}
              className="row"
              aria-pressed={x.id === selected}
              onClick={() => {
                pick(x.id)
                setError('')
              }}
            >
              <span className="accountglyph" data-tone={x.tone}>
                {x.online ? <Logo name={x.provider} size={17} /> : <CloudOff size={17} />}
              </span>
              <span className="column space">
                <b>{x.name}</b>
                <small>{x.online ? x.address : 'Check sync'}</small>
              </span>
              <ChevronRight size={14} />
            </button>
          ))}
          <button
            type="button"
            className="row addAccount"
            aria-pressed={selected === 'add'}
            onClick={() => {
              pick('add')
              setError('')
            }}
          >
            <Plus size={16} /> Add calendar
          </button>
          <button
            type="button"
            className="row profiletab"
            aria-pressed={selected === 'profile'}
            onClick={() => pick('profile')}
          >
            <UserRound size={17} />
            My profile
          </button>
        </nav>
        <div className="stack gap12 accountsettings">
          {selected === 'profile' ? (
            <>
              <h3>My profile</h3>
              <label>
                <Caption icon={UserRound}>Your name on scheduling links</Caption>
                <input value={owner} maxLength={60} onChange={(e) => setOwner(e.target.value)} />
              </label>
              <div className="options">
                <SwitchRow icon={Globe2} label="Calendar time zone">
                  <small>{s.zone}</small>
                </SwitchRow>
                <SwitchRow
                  icon={Bot}
                  label="Assistant"
                  hint={
                    s.capabilities.remoteAI
                      ? 'Cloud requests require your selection in the assistant.'
                      : 'Prompts stay on this device with the built-in options.'
                  }
                >
                  <small>{s.capabilities.ai}</small>
                </SwitchRow>
              </div>
            </>
          ) : a ? (
            <>
              <div className="accountheading row">
                <span className="accountglyph" data-tone={a.tone}>
                  <Logo name={a.provider} size={21} />
                </span>
                <div className="column space">
                  <h3>{a.name || 'New calendar'}</h3>
                  <small>{a.address}</small>
                </div>
                <small className="statuspill">
                  {a.provider === Provider.Local
                    ? 'Local'
                    : !a.online
                      ? 'Offline'
                      : a.write
                        ? 'Read and publish'
                        : 'Read only'}
                </small>
              </div>
              <div className="fields appearance">
                <label>
                  <Caption icon={CalendarDays}>Calendar name</Caption>
                  <input maxLength={50} value={a.name} onChange={(e) => set({ name: e.target.value })} />
                </label>
                <fieldset className="swatchfield">
                  <legend>
                    <Caption icon={Palette}>Color</Caption>
                  </legend>
                  <div className="row">
                    {Object.values(Color).map((tone) => (
                      <button
                        type="button"
                        key={tone}
                        title={tone}
                        aria-label={tone + ' calendar color'}
                        aria-pressed={tone === a.tone}
                        data-tone={tone}
                        onClick={() => set({ tone })}
                      >
                        {tone === a.tone && <Check size={14} />}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
              {a.issue && <div className="warning">{a.issue}</div>}
              {a.synced && <small>Last synced {new Date(a.synced).toLocaleString()}</small>}
              <div className="options">
                <SwitchRow icon={Eye} label="Show in calendar">
                  <Toggle label="Show in calendar" on={a.show} act={() => set({ show: !a.show })} />
                </SwitchRow>
                <SwitchRow
                  icon={CalendarCheck}
                  label="Check availability before booking"
                  hint="Protect busy times even when this calendar is hidden."
                >
                  <Toggle
                    label="Check availability before booking"
                    on={a.checks}
                    act={() => set({ checks: !a.checks })}
                  />
                </SwitchRow>
                {a.mailGranted && (
                  <SwitchRow icon={Mail} label="Include starred or flagged mail">
                    <Toggle
                      label="Include starred or flagged mail"
                      on={a.inbox}
                      act={() => set({ inbox: !a.inbox })}
                    />
                  </SwitchRow>
                )}
              </div>
              <div className="projection stack gap8">
                <b className="row">
                  <LockKeyhole size={15} /> Mirror as Busy
                </b>
                <small>
                  Only occupied times appear on these calendars. Local copies affect availability and
                  exports. Connected destinations publish private Busy events.
                </small>
                {accounts
                  .filter((b) => b.id !== a.id && (b.provider === Provider.Local || b.write))
                  .map((b) => (
                    <div key={b.id}>
                      {toggle(b.name + ' · ' + b.address, a.mirrorTo.includes(b.id), () =>
                        set({
                          mirrorTo: a.mirrorTo.includes(b.id)
                            ? a.mirrorTo.filter((id) => id !== b.id)
                            : a.mirrorTo.concat(b.id),
                        }),
                      )}
                    </div>
                  ))}
              </div>
              <button
                type="button"
                className="link"
                disabled={busy || dirty}
                onClick={() => run(() => download(a.id))}
              >
                <Download size={15} />
                Export as iCalendar
              </button>
              {a.provider === Provider.Local ? (
                <label>
                  <Caption icon={Upload}>Import iCalendar (.ics)</Caption>
                  <small>
                    Repeating events become individual entries from 30 days ago through the next 365
                    days.
                  </small>
                  <input
                    type="file"
                    accept=".ics,text/calendar"
                    disabled={busy || dirty}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file)
                        void run(async () => {
                          await update(api.importCalendar(a.id, await file.text(), s.version))
                          close()
                        })
                    }}
                  />
                </label>
              ) : (
                <button
                  type="button"
                  className="link"
                  disabled={busy || dirty}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Disconnect and keep this as a local calendar? Its links will pause. Imported events and mail previews will disappear. Copies already published to this provider will stay there.',
                      )
                    )
                      void run(() => update(api.disconnect(a.id, s.version)))
                  }}
                >
                  <Unplug size={15} />
                  Disconnect account
                </button>
              )}
            </>
          ) : (
            <>
              <Providers state={s} accept={accept} disabled={busy || dirty} run={run} />
              <form
                className="localadd"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!name.trim()) return
                  const id = uid()
                  setAccounts([
                    ...accounts,
                    {
                      id,
                      name: name.trim(),
                      tone: Color.Mint,
                      address: 'Local calendar',
                      provider: Provider.Local,
                      checks: true,
                      show: true,
                      inbox: false,
                      online: true,
                      mirrorTo: [],
                    },
                  ])
                  pick(id)
                  setName('')
                }}
              >
                <label>
                  <Caption icon={CalendarPlus}>New local calendar</Caption>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Advisory"
                    maxLength={50}
                  />
                </label>
                <button type="submit" className="btn quiet" disabled={!name.trim()}>
                  Add local calendar
                </button>
              </form>
            </>
          )}
          {error && (
            <div className="warning" role="alert">
              {error}
            </div>
          )}
        </div>
      </div>
      <div className="actions row">
        {s.capabilities.paired && (
          <IconButton
            label="Sign out this browser"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api.logout()
                location.reload()
              })
            }
          >
            <LogOut />
          </IconButton>
        )}
        {s.accounts.some((b) => b.provider !== Provider.Local) && (
          <button
            type="button"
            className="btn quiet"
            disabled={busy || dirty}
            onClick={() => run(() => update(api.sync()))}
          >
            <RefreshCw />
            {busy ? 'Syncing…' : 'Sync now'}
          </button>
        )}
        <span className="space" />
        <button type="button" className="btn quiet" onClick={close}>
          Close
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !dirty || !owner.trim() || accounts.some((x) => !x.name.trim())}
          onClick={() => save('Settings saved', owner, { owner, accounts })}
        >
          Save changes
        </button>
      </div>
    </Modal>
  )
}
