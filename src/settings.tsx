import { api, download } from './api.ts'
import type { Data } from './model.ts'
import { useState } from 'react'
import {
  ArrowRight,
  Plus,
  ChevronRight,
  LockKeyhole,
  Trash2,
  Pin,
  PinOff,
  Edit3,
  NotebookPen,
  CalendarClock,
} from 'lucide-react'
import {
  type Account,
  type Snapshot,
  type Entry,
  mainAccount,
  week,
  dayName,
  iso,
  dayOffset,
  clock,
  when,
  minutes,
  uid,
  focusTotal,
  lengthText,
  validate,
  revision,
  ended,
} from './model.ts'
import { Logo, Toggle, Select, Modal, IconButton, Detail } from './ui.tsx'

export type Save = (label: string, detail: string, change: Partial<Snapshot>) => Promise<boolean>
type Common = { s: Snapshot; close: () => void; save: Save }

export function SyncSettings({
  s,
  close,
  save,
  start,
  accept,
}: Common & { s: Data; start?: string; accept: (data: Data) => void }) {
  const [selected, pick] = useState(start || 'work')
  const [accounts, setAccounts] = useState(s.accounts)
  const [owner, setOwner] = useState(s.owner)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mail, setMail] = useState(false)
  const [write, setWrite] = useState(false)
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
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function update(path: string, body: object = {}) {
    const next = await api<Data>(path, { version: s.version, ...body })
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
                  onChange={(e) => set({ tone: e.target.value as Account['tone'] })}
                >
                  {['blue', 'peach', 'mint', 'sand', 'rose'].map((c) => (
                    <option key={c} value={c}>
                      {c[0].toUpperCase() + c.slice(1)}
                    </option>
                  ))}
                </Select>
              </label>
              {a.issue && <div className="warning">{a.issue}</div>}
              {a.provider !== 'local' && (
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
                  .filter((b) => b.id !== a.id && (b.provider === 'local' || b.write))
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
                className="link"
                disabled={busy || dirty}
                onClick={() => run(() => download(a.id))}
              >
                Export as iCalendar
              </button>
              {a.provider === 'local' ? (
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
                          await update('import', { id: a.id, text: await file.text() })
                          close()
                        })
                    }}
                  />
                </label>
              ) : (
                <button
                  className="link"
                  disabled={busy || dirty}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Disconnect this account and pause its links? Imported events will disappear. Existing copies stay on the disconnected provider.',
                      )
                    )
                      void run(() => update('disconnect', { id: a.id }))
                  }}
                >
                  Disconnect account
                </button>
              )}
            </>
          ) : (
            <>
              <h3>Connect a calendar</h3>
              <small>
                Use one or more accounts. Daymark checks the primary calendar of each account every three
                minutes.
              </small>
              {toggle('Include starred Gmail or flagged Outlook mail', mail, () => setMail(!mail))}
              {toggle('Allow calendar writes', write, () => setWrite(!write))}
              {write && (
                <small>
                  Daymark will publish the times and titles you create here on this account and any Busy
                  copies you enable. It never emails guests.
                </small>
              )}
              {(['calendar', 'outlook'] as const).map((provider) => {
                const ready = provider === 'calendar' ? s.capabilities.google : s.capabilities.microsoft
                return (
                  <button
                    key={provider}
                    disabled={!ready || busy || dirty}
                    className="btn quiet"
                    onClick={() =>
                      run(async () => {
                        const { url } = await api<{ url: string }>('connect', { provider, mail, write })
                        location.assign(url)
                      })
                    }
                  >
                    <Logo name={provider} />
                    {provider === 'calendar' ? 'Google Calendar' : 'Microsoft Outlook'}
                    {ready ? '' : ' · Setup required'}
                  </button>
                )
              })}
              {(!s.capabilities.google || !s.capabilities.microsoft) && (
                <small>
                  Configure client IDs and secrets in .env to enable providers. See the{' '}
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href="https://github.com/amirrmonfared/daymark/blob/main/docs/connections.md"
                  >
                    connection guide
                  </a>
                  .
                </small>
              )}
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
                      tone: 'mint',
                      address: 'Local calendar',
                      provider: 'local',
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
                <button className="btn quiet" disabled={!name.trim()}>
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
        </div>
      </div>
      <div className="actions row">
        {s.accounts.some((b) => b.provider !== 'local') && (
          <button
            className="btn quiet"
            disabled={busy || dirty}
            onClick={() => run(() => update('sync'))}
          >
            {busy ? 'Syncing…' : 'Sync now'}
          </button>
        )}
        <span className="space" />
        <button className="btn quiet" onClick={close}>
          Close
        </button>
        <button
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

export function FocusSettings({
  s,
  day,
  close,
  save,
  plan,
}: { day: number; plan: (s: Snapshot) => void } & Common) {
  const [goal, setGoal] = useState(s.goal)
  const [block, setBlock] = useState(s.block)
  const total = focusTotal(s, week(day, 7))
  return (
    <Modal title="Focus time" close={close}>
      <div className="stack">
        <div className="focuschart">
          <div className="row">
            <b>{lengthText(total)} scheduled</b>
            <span className="space" />
            <small>{lengthText(goal)} goal</small>
          </div>
          <div className="weekbars">
            {week(day).map((d) => (
              <div key={d}>
                <span style={{ height: Math.min(100, focusTotal(s, [d]) / 3) + '%' }} />
                <small>{dayName(d, { weekday: 'short' })}</small>
              </div>
            ))}
          </div>
        </div>
        <label>
          Weekly target
          <Select value={goal} onChange={(e) => setGoal(+e.target.value)}>
            {Array.from({ length: 20 }, (_, i) => (
              <option key={i} value={(i + 1) * 60}>
                {i + 1} hours
              </option>
            ))}
          </Select>
        </label>
        <label>
          Preferred block length
          <Select value={block} onChange={(e) => setBlock(+e.target.value)}>
            {[30, 45, 60, 90, 120, 150, 180].map((m) => (
              <option key={m} value={m}>
                {lengthText(m)}
              </option>
            ))}
          </Select>
        </label>
        <p className="sub">
          Daymark looks for uninterrupted time between 09:00 and 18:00 on weekdays. Pinned events and
          busy calendars stay protected.
        </p>
      </div>
      <div className="actions row">
        <button
          className="btn quiet"
          onClick={() => save('Focus rules saved', lengthText(goal) + ' per week', { goal, block })}
        >
          Save rules
        </button>
        <span className="space" />
        <button
          className="btn action"
          disabled={total >= goal}
          onClick={async () => {
            if (goal !== s.goal || block !== s.block)
              if (!(await save('Focus rules saved', lengthText(goal) + ' per week', { goal, block })))
                return
            plan({ ...s, goal, block })
          }}
        >
          {total >= goal ? 'Goal covered' : 'Save & plan ' + lengthText(goal - total)}
          <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}
export function EventForm({
  s,
  existing,
  initial,
  close,
  save,
  find,
  prep,
  compare,
}: Common & {
  prep: (e: Entry) => void
  existing?: Entry
  initial: Entry
  find: (e: Entry) => void
  compare: (e: Entry, old?: Entry) => void
}) {
  const [e, set] = useState(initial)
  const [edit, setEdit] = useState(!existing)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [rev] = useState(() => revision(s))
  const account = mainAccount(s, e.account)
  const patch = (p: Partial<Entry>) => {
    set({ ...e, ...p })
    setError('')
  }
  const description = account.mirrorTo.map((id) => mainAccount(s, id).name).join(', ')
  return (
    <Modal title={edit ? (existing ? 'Edit event' : 'New event') : existing!.title} close={close}>
      {!edit && existing ? (
        <>
          <div className="stack">
            <Detail event={existing} s={s} />
            {description && (
              <div className="projection">
                <div className="row">
                  <LockKeyhole size={15} />
                  Busy on {description}
                </div>
                <small>Only the occupied time is mirrored.</small>
              </div>
            )}
            <div className="buttonlist">
              {existing.kind === 'meeting' && !ended(existing) && (
                <button onClick={() => prep(existing)}>
                  <NotebookPen />
                  Plan 30 minutes of prep <ChevronRight />
                </button>
              )}
              {!existing.external && !ended(existing) && (
                <button disabled={e.pinned} onClick={() => find(existing)}>
                  <CalendarClock />
                  Find another time <ChevronRight />
                </button>
              )}
              {!existing.external && (
                <button
                  onClick={() =>
                    save(e.pinned ? 'Event unpinned' : 'Event pinned', e.title + ' · ' + when(e), {
                      events: s.events.map((x) => (x.id === e.id ? { ...e, pinned: !e.pinned } : x)),
                    })
                  }
                >
                  {e.pinned ? <PinOff /> : <Pin />}
                  {e.pinned ? 'Unpin event' : 'Pin this time'}
                  <ChevronRight />
                </button>
              )}
            </div>
          </div>
          <div className="row actions">
            {existing.external ? (
              <small>Edit this event on its original calendar.</small>
            ) : !confirm ? (
              <>
                <IconButton label="Delete event" onClick={() => setConfirm(true)}>
                  <Trash2 />
                </IconButton>
                <span className="space" />
                <button className="btn primary" onClick={() => setEdit(true)}>
                  <Edit3 />
                  Edit
                </button>
              </>
            ) : (
              <>
                <span className="space">Delete event?</span>
                <button className="btn quiet" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
                <button
                  className="btn danger"
                  onClick={() =>
                    save('Event removed', e.title + ' · ' + when(e), {
                      events: s.events.filter((x) => x.id !== e.id),
                    })
                  }
                >
                  Delete
                </button>
              </>
            )}
          </div>
        </>
      ) : (
        <form
          onSubmit={(ev) => {
            ev.preventDefault()
            const v = validate(s, [{ before: existing, after: e }], rev)
            if (v) return setError(v)
            const event = { ...e, title: e.title.trim() }
            if (e.guests.length || existing?.guests.length) return compare(event, existing)
            save(
              existing ? 'Event updated' : 'Event added',
              event.title + ' · ' + when(event) + ' · ' + account.name,
              {
                events: [...s.events.filter((x) => x.id !== e.id), event],
                accounts: s.accounts.map((a) => (a.id === event.account ? { ...a, show: true } : a)),
                ...(e.kind === 'focus' ? { focusVisible: true } : {}),
              },
            )
          }}
        >
          <div className="stack gap12">
            <label>
              Title
              <input
                required
                maxLength={120}
                value={e.title}
                placeholder="What are you planning?"
                onChange={(ev) => patch({ title: ev.target.value })}
              />
            </label>
            <div className="fields">
              <label>
                Calendar
                <Select
                  value={e.account}
                  disabled={!!existing}
                  onChange={(ev) => patch({ account: ev.target.value })}
                >
                  {s.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                Type
                <Select
                  value={e.kind}
                  onChange={(ev) =>
                    patch({
                      kind: ev.target.value as Entry['kind'],
                      icon: undefined,
                    })
                  }
                >
                  <option value="meeting">Meeting</option>
                  <option value="focus">Focus time</option>
                  <option value="personal">Personal</option>
                  <option value="task">Task</option>
                </Select>
              </label>
            </div>
            <label>
              Date in {s.zone}
              <input
                required
                type="date"
                disabled={e.pinned}
                min="1970-01-01"
                max="2200-12-31"
                value={iso(e.day)}
                onChange={(ev) =>
                  ev.target.value && patch({ day: dayOffset(new Date(ev.target.value + 'T00:00:00Z')) })
                }
              />
            </label>
            <div className="fields">
              <label>
                Start
                <input
                  required
                  type="time"
                  disabled={e.pinned}
                  value={clock(e.start)}
                  onChange={(ev) => ev.target.value && patch({ start: minutes(ev.target.value) })}
                />
              </label>
              <label>
                Minutes
                <input
                  required
                  type="number"
                  disabled={e.pinned}
                  min={15}
                  max={1440}
                  value={e.duration || ''}
                  onChange={(ev) => patch({ duration: +ev.target.value })}
                />
              </label>
            </div>
            <label>
              Event icon
              <Select
                value={e.icon || ''}
                onChange={(ev) => patch({ icon: (ev.target.value as Entry['icon']) || undefined })}
              >
                <option value="">Automatic</option>
                {Object.entries({
                  meet: 'Google Meet',
                  teams: 'Microsoft Teams',
                  zoom: 'Zoom',
                  linear: 'Linear',
                  notion: 'Notion',
                  slack: 'Slack',
                  figma: 'Figma',
                  calendar: 'Google Calendar',
                  outlook: 'Outlook',
                  gmail: 'Gmail',
                  local: 'Calendar',
                }).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Guests
              <input
                value={e.guests.join(',')}
                placeholder="Names or emails · no invites sent"
                onChange={(ev) => patch({ guests: ev.target.value ? ev.target.value.split(',') : [] })}
              />
            </label>
            <label>
              Location or meeting link
              <input
                value={e.place || ''}
                maxLength={300}
                onChange={(ev) => patch({ place: ev.target.value })}
                placeholder="Office or https://…"
              />
            </label>
            <label>
              Notes
              <input
                value={e.note || ''}
                placeholder="Add context"
                onChange={(ev) => patch({ note: ev.target.value })}
              />
            </label>
            <small className="row">
              <Logo name={account.provider} />
              {account.address} · {account.write ? 'Publishes title and time' : 'Saved locally'}
            </small>
            {error && (
              <div role="alert" className="warning">
                {error}
              </div>
            )}
          </div>
          <div className="row actions">
            <span className="space" />
            <button className="btn quiet" type="button" onClick={close}>
              Cancel
            </button>
            <button className="btn primary">
              {e.guests.length || existing?.guests.length ? 'Review change' : 'Save event'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
