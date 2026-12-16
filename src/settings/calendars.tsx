import { api, download, messageOf } from '../api.ts'
import { useState } from 'react'
import { Plus, ChevronRight, LockKeyhole } from 'lucide-react'
import {
  type Account,
  type Data,
  Provider,
  Color,
  accountSchema,
  uid,
} from '../../shared/calendar/index.ts'
import { Logo, Toggle, Select, Modal } from '../ui.tsx'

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
    <Modal title="Calendars & sync" wide close={close}>
      <div className="settings">
        <nav className="accountlist">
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
              <Logo name={x.provider} />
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
            aria-pressed={!a}
            onClick={() => {
              pick('add')
              setError('')
            }}
          >
            <Plus size={16} /> Add calendar
          </button>
        </nav>
        <div className="stack gap12">
          {a ? (
            <>
              <label>
                Calendar name
                <input maxLength={50} value={a.name} onChange={(e) => set({ name: e.target.value })} />
              </label>
              <label>
                Color
                <Select
                  value={a.tone}
                  onChange={(e) => set({ tone: accountSchema.shape.tone.parse(e.target.value) })}
                >
                  {Object.values(Color).map((c) => (
                    <option key={c} value={c}>
                      {c[0].toUpperCase() + c.slice(1)}
                    </option>
                  ))}
                </Select>
              </label>
              {a.issue && <div className="warning">{a.issue}</div>}
              {a.provider !== Provider.Local && (
                <small>
                  {a.address} · {a.write ? 'Read and publish' : 'Read only'}
                  {a.synced ? ' · Synced ' + new Date(a.synced).toLocaleTimeString() : ''}
                </small>
              )}
              {toggle('Show in calendar', a.show, () => set({ show: !a.show }))}
              {toggle('Check availability before booking', a.checks, () => set({ checks: !a.checks }))}
              {a.mailGranted &&
                toggle('Include starred or flagged mail', a.inbox, () => set({ inbox: !a.inbox }))}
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
                Export as iCalendar
              </button>
              {a.provider === Provider.Local ? (
                <label>
                  Import iCalendar (.ics)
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
                        'Disconnect this account and pause its links? Imported events will disappear. Existing copies stay on the disconnected provider.',
                      )
                    )
                      void run(() => update(api.disconnect(a.id, s.version)))
                  }}
                >
                  Disconnect account
                </button>
              )}
            </>
          ) : (
            <>
              <Providers state={s} accept={accept} disabled={busy || dirty} run={run} />
              <form
                className="stack gap8"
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
                  New local calendar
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
          <label>
            Your name on scheduling links
            <input value={owner} maxLength={60} onChange={(e) => setOwner(e.target.value)} />
          </label>
          <small>
            {s.zone} · {s.capabilities.ai}
          </small>
          {s.capabilities.paired && (
            <button
              type="button"
              className="link"
              onClick={() =>
                run(async () => {
                  await api.logout()
                  location.reload()
                })
              }
            >
              Sign out this browser
            </button>
          )}
        </div>
      </div>
      <div className="actions row">
        {s.accounts.some((b) => b.provider !== Provider.Local) && (
          <button
            type="button"
            className="btn quiet"
            disabled={busy || dirty}
            onClick={() => run(() => update(api.sync()))}
          >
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
