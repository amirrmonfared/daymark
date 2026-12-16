import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { useEffect, useCallback, useRef, useState, useLayoutEffect } from 'react'
import {
  Search,
  CalendarDays,
  Sun,
  Moon,
  Inbox,
  Link2,
  Headphones,
  Plus,
  PanelLeftClose,
  RefreshCw,
  Settings,
  ArrowUpRight,
  CloudOff,
  Check,
} from 'lucide-react'
import {
  type Account,
  type Data,
  type Entry,
  EventKind,
  type Plan,
  alerts,
  dayName,
  focusPlan,
  focusTotal,
  lengthText,
  mainAccount,
  revision,
  slotPlan,
  localTime,
  uid,
  unavailable,
  updated,
  planError,
  selectedChoice,
  week,
  when,
  messagePlan,
  preparation,
} from '../shared/calendar/index.ts'
import { IconButton, Logo, Mark, Mini, Modal, Tick, EntryRow } from './ui.tsx'
import { CalendarView, type View } from './calendar.tsx'
import { Assistant, type Pane, type Answer } from './assistant.tsx'
import { EventForm, FocusSettings, SyncSettings, type Save } from './settings/index.ts'
import { Guest } from './guest.tsx'
import { api, ApiError, messageOf } from './api.ts'
import { Failure } from '../shared/contracts.ts'
import { PairBrowser } from './pairing.tsx'
import { Links } from './links.tsx'

function useWidth(query: string) {
  const [yes, set] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const update = () => set(mq.matches)
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [query])
  return yes
}
type Dialog =
  | { name: 'links' | 'search' | 'focus' }
  | { name: 'sync'; start?: string; issue?: string }
  | { name: 'event'; item: Entry; existing?: Entry }
function App({ data, initialDialog }: { data: Data; initialDialog?: Dialog }) {
  const mobile = useWidth('(max-width: 760px)')
  const compact = useWidth('(max-width: 1159px)')
  const small = useWidth('(max-width: 949px)')
  const [s, set] = useState(data)
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('daymark-theme') === 'dark'
    } catch {
      return false
    }
  })
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('daymark-theme', dark ? 'dark' : 'light')
    } catch {}
  }, [dark])
  const at = localTime(s.zone)
  const { today, now } = at
  const [day, changeDay] = useState(today)
  const [view, setView] = useState<View>(mobile ? 'Day' : 'Week')
  const [modal, dialog] = useState<Dialog | undefined>(initialDialog)
  const [collapsed, collapse] = useState(false)
  const [left, nav] = useState(false)
  const [hidden, hide] = useState(false)
  const [overlay, raise] = useState(false)
  const [pane, showPane] = useState<Pane>('brief')
  const [answer, setAnswer] = useState<Answer>({ title: '', text: '' })
  const [plan, propose] = useState<Plan>()
  const [excluded, exclude] = useState<ReadonlySet<string>>(new Set())
  const [index, select] = useState(0)
  const [proposed, preview] = useState(true)
  const [query, search] = useState('')
  const [failed, setFailed] = useState(false)
  const [notice, setNotice] = useState('')

  const [canUndo, undoable] = useState(false)
  const pending = useRef(false)
  const [offline, setOffline] = useState(false)
  const timer = useRef<number>(0)
  const input = useRef<HTMLInputElement>(null)
  const sideRef = useRef<HTMLElement>(null)
  const returnTo = useRef<{ day: number; view: View }>(undefined)
  const stale = !!plan && plan.revision !== revision(s)
  const current = stale ? undefined : selectedChoice(plan, index, excluded)
  function toggleBlock(id: string) {
    const next = new Set(excluded)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    exclude(next)
  }
  const assistantVisible = compact ? overlay : !hidden
  const sideVisible = small ? left : !collapsed
  const down = unavailable(s)
  const goal = focusTotal(s, week(day, 7))
  const queue = alerts(s)
  const close = () => dialog(undefined)
  function toast(txt: string, withUndo = false, error = false) {
    setFailed(error)
    window.clearTimeout(timer.current)
    setNotice(txt)
    undoable(withUndo)
    timer.current = window.setTimeout(() => setNotice(''), withUndo ? 6000 : 3600)
  }
  const accept = useCallback((update: Data) => {
    set((prev) => (prev.version > update.version ? prev : update))
    setOffline(false)
  }, [])
  async function mutate(send: () => Promise<Data>, label: string) {
    if (pending.current) return false
    pending.current = true
    try {
      const data = await send()
      accept(data)
      if (modal?.name !== 'links') close()
      toast(label, data.canUndo)
      return true
    } catch (err) {
      toast(messageOf(err), false, true)
      await api
        .state()
        .then(accept)
        .catch(() => setOffline(true))
      return false
    } finally {
      pending.current = false
    }
  }
  const save: Save = (label, detail, patch) =>
    mutate(() => api.edit({ version: s.version, patch, label, detail }), label)
  async function undo() {
    if (!s.canUndo) return
    if (await mutate(() => api.undo(s.version), 'Latest change undone')) {
      propose(undefined)
      showPane('brief')
    }
  }
  function panel(p: Pane) {
    if (p !== 'activity') setNotice('')
    showPane(p)
    nav(false)
    hide(false)
    raise(true)
  }
  const [focusRequest, requestFocus] = useState(0)
  useLayoutEffect(() => {
    if (focusRequest) input.current?.focus()
  }, [focusRequest])
  function ask() {
    panel(pane === 'plan' && plan?.slot && !stale ? 'plan' : 'brief')
    requestFocus((n) => n + 1)
  }
  function dismiss() {
    hide(true)
    raise(false)
  }
  function choose(d: number) {
    changeDay(d)
    nav(false)
    if (d - week(d)[0] > 4 && view === 'Week') setView('Day')
  }
  function show(d: Dialog) {
    setNotice('')
    nav(false)
    dialog(d)
  }
  function showSync(start?: string) {
    show({ name: 'sync', start })
  }
  function find() {
    search('')
    show({ name: 'search' })
  }
  function open(e: Entry) {
    show({ name: 'event', item: e, existing: e })
  }
  function add(d: number, t?: number) {
    if (t === undefined && d === today && now > 1410) d++
    const start = t ?? (d === today ? Math.ceil(now / 30) * 30 : 540)
    show({
      name: 'event',
      item: {
        id: uid(),
        title: '',
        day: d,
        start,
        duration: Math.min(60, 1440 - start),
        account: 'work',
        kind: EventKind.Meeting,

        guests: [],
      },
    })
  }
  function selectOption(n: number, p = plan) {
    exclude(new Set())
    if (n === -1) {
      if (returnTo.current) {
        changeDay(returnTo.current.day)
        setView(mobile && returnTo.current.view !== 'Agenda' ? 'Day' : returnTo.current.view)
      }
      returnTo.current = undefined
      propose(undefined)
      panel('brief')
      toast('Plan discarded')
      return
    }
    const option = p?.options[n]
    const destination = option?.changes.find((c) => c.after)?.after
    select(n)
    preview(true)
    if (destination) {
      choose(destination.day)
      if (!mobile) setView(destination.day - week(destination.day)[0] > 4 ? '7 days' : 'Week')
      else setView('Day')
    }
  }
  function stage(p: Plan, choice = 0) {
    if (!plan) returnTo.current = { day, view }
    close()
    propose(p)
    selectOption(choice, p)
    panel('plan')
  }
  function compare(after: Entry, before?: Entry) {
    stage({
      title: before ? 'Update ' + before.title : 'Schedule ' + after.title,
      options: [
        {
          label: 'Review event',
          why: after.guests.length
            ? 'The organizer and guests are shown above. No email will leave this device.'
            : 'Only this event and its Busy copies change.',
          changes: [{ before, after }],
        },
      ],
      revision: revision(s),
    })
  }
  async function apply() {
    if (!plan || !current?.changes.length) return
    const error = planError(s, plan, current.changes)
    if (error) {
      toast(error)
      return
    }
    const changed = current.changes.flatMap((c) => (c.after ? [c.after] : []))
    const summary = changed
      .map((e) => e.title + ' · ' + when(e) + ' · ' + mainAccount(s, e.account).name)
      .join(' / ')
    const ok = await save('Plan applied', summary, {
      events: updated(s.events, current.changes),
      archive: plan.request ? [...s.archive, plan.request] : s.archive,
    })
    if (ok) {
      propose(undefined)
      panel('activity')
    }
  }
  function flip(account: Account) {
    void save('Visibility changed', account.name, {
      accounts: s.accounts.map((a) => (a.id === account.id ? { ...a, show: !a.show } : a)),
    })
  }
  useEffect(() => {
    async function refresh() {
      if (document.hidden || pending.current || modal) return
      try {
        accept(await api.state())
      } catch {
        setOffline(true)
      }
    }
    const timer = window.setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [modal, accept])
  useEffect(() => {
    setView(mobile ? 'Day' : 'Week')
    nav(false)
    raise(false)
  }, [mobile, compact])
  useEffect(() => {
    function keypress(e: KeyboardEvent) {
      if (modal) return
      if (e.key === 'Escape') {
        if (left) nav(false)
        else if (overlay && compact) dismiss()
        else if (pane !== 'brief') panel('brief')
        else input.current?.blur()
      }
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        ask()
        return
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return
      if (e.key === '/') {
        e.preventDefault()
        find()
      }
      if (e.key === 't') choose(today)
      if (e.key === 'c') add(day)
      if (e.key === 'd') setView('Day')
      if (e.key === 'w' && !mobile) setView('Week')
      if (e.key === 'a') setView('Agenda')
    }
    window.addEventListener('keydown', keypress)
    return () => window.removeEventListener('keydown', keypress)
  })
  const results = s.events
    .filter((e) =>
      [e.title, e.place, e.note, e.guests.join(' '), mainAccount(s, e.account).name]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort((a, b) => a.day - b.day || a.start - b.start)
  return (
    <div className={'app ' + (sideVisible ? '' : 'noside ') + (assistantVisible ? '' : 'norail ')}>
      {((left && small) || (overlay && compact)) && (
        <button
          type="button"
          aria-label="Close panel"
          className="shade"
          onClick={() => {
            nav(false)
            raise(false)
          }}
        />
      )}
      {sideVisible && (
        <aside ref={sideRef} className="sidebar" aria-label="Navigation">
          <div className="brandrow row">
            <Mark size={32} />
            <span>Daymark</span>
            <span className="space" />
            <IconButton
              label="Collapse sidebar"
              onClick={() => {
                nav(false)
                if (!small) collapse(true)
              }}
            >
              <PanelLeftClose />
            </IconButton>
          </div>
          <div className="sidescroll">
            <nav>
              <button
                type="button"
                className={pane !== 'inbox' || !assistantVisible ? 'active' : ''}
                onClick={() => {
                  nav(false)
                  showPane('brief')
                  setView(mobile ? 'Day' : 'Week')
                  if (compact) raise(false)
                }}
              >
                <CalendarDays />
                Calendar
              </button>
              <button
                type="button"
                className={pane === 'inbox' && assistantVisible ? 'active' : ''}
                onClick={() => panel('inbox')}
              >
                <Inbox />
                Inbox
                <span className="space" />
                {queue.length > 0 && <span className="count">{queue.length}</span>}
              </button>
              <button type="button" onClick={() => show({ name: 'links' })}>
                <Link2 />
                Scheduling links
              </button>
              <button type="button" onClick={() => show({ name: 'focus' })}>
                <Headphones />
                Focus time
              </button>
            </nav>
            <Mini today={today} day={day} choose={choose} view={view} />
            <section className="calendars">
              <div className="row">
                <strong>My calendars</strong>
                <span className="space" />
                <IconButton label="Add calendar account" onClick={() => showSync('add')}>
                  <Plus />
                </IconButton>
              </div>
              {s.accounts.map((a) => (
                <div key={a.id} className="calrow row">
                  <button
                    type="button"
                    className="row space"
                    data-tone={a.tone}
                    aria-pressed={a.show}
                    onClick={() => flip(a)}
                  >
                    <Tick on={a.show} />
                    <span>{a.name}</span>
                  </button>
                  <IconButton label={a.name + ' account settings'} onClick={() => showSync(a.id)}>
                    {!a.online ? <CloudOff /> : <Logo name={a.provider} size={16} />}
                  </IconButton>
                </div>
              ))}
              <div className="calrow row">
                <button
                  type="button"
                  className="row space"
                  data-tone="violet"
                  aria-pressed={s.focusVisible}
                  onClick={() =>
                    save('Visibility changed', 'Focus blocks', { focusVisible: !s.focusVisible })
                  }
                >
                  <Tick on={s.focusVisible} />
                  Focus blocks
                </button>
                <IconButton label="Focus goal" onClick={() => show({ name: 'focus' })}>
                  <Headphones size={15} />
                </IconButton>
              </div>
              <button
                type="button"
                className={'syncstatus row ' + (down ? 'alert' : '')}
                onClick={() => showSync()}
              >
                {down ? <CloudOff size={14} /> : <RefreshCw size={13} />}
                {down ? 'Check sync' : 'Manage sync'}
              </button>
            </section>
            <button type="button" className="progress" onClick={() => show({ name: 'focus' })}>
              <span className="row">
                <b>Weekly focus</b>
                <span className="space" />
                <ArrowUpRight size={14} />
              </span>
              <span className="meter">
                {Array.from({ length: 28 }, (_, i) => i + 1).map((step) => (
                  <i key={step} className={step <= Math.round((goal / s.goal) * 28) ? 'filled' : ''} />
                ))}
              </span>
              <small>
                <b>{lengthText(goal)}</b> of {lengthText(s.goal)}
              </small>
            </button>
          </div>
          <div className="profile row">
            <button
              type="button"
              className="profileUser row space"
              onClick={() => showSync('profile')}
              aria-label="Settings and account sync"
            >
              <span className="avatar">
                {s.owner
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('')
                  .toUpperCase()}
              </span>
              <span className="column space">
                <b>{s.owner}</b>
                <small>{offline ? 'Offline' : s.zone.split('/').pop()?.replaceAll('_', ' ')}</small>
              </span>
            </button>
            <IconButton
              label={dark ? 'Use light theme' : 'Use dark theme'}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </IconButton>
            <IconButton label="Settings" onClick={() => showSync()}>
              <Settings />
            </IconButton>
          </div>
        </aside>
      )}
      <CalendarView
        s={s}
        day={day}
        choose={choose}
        view={view}
        setView={setView}
        preview={current}
        proposed={proposed}
        togglePlan={() => preview(!proposed)}
        incoming={
          !assistantVisible && !plan && queue[0] ? () => stage(messagePlan(s, queue[0])) : undefined
        }

        open={open}
        add={add}
        move={(e, d, t) => {
          if (d !== e.day || t !== e.start) compare({ ...e, day: d, start: t }, e)
        }}
        search={find}
        mobile={mobile}
        tools={!sideVisible || small}
        menu={() => {
          if (small) nav(true)
          else collapse(false)
        }}
        ask={() => panel(plan ? 'plan' : 'brief')}
        showAsk={!assistantVisible || compact}
        reveal={() => panel('plan')}
      />
      {assistantVisible && (
        <Assistant
          s={s}
          day={day}
          pane={pane}
          panel={panel}
          close={dismiss}
          plan={plan}
          excluded={excluded}
          toggleBlock={toggleBlock}
          stale={stale}
          index={index}
          select={selectOption}
          stage={stage}
          apply={apply}
          undo={undo}
          open={open}
          settings={() => showSync(s.events.length ? undefined : 'add')}
          links={() => show({ name: 'links' })}
          archive={(m) => save('Request dismissed', m.subject, { archive: [...s.archive, m.id] })}
          input={input}
          answer={answer}
          reply={(a) => {
            setAnswer(a)
            panel('answer')
          }}
          showCalendar={() => raise(false)}
          compact={compact}
        />
      )}
      {modal?.name === 'sync' && (
        <SyncSettings
          s={s}
          issue={modal.issue}
          save={save}
          close={close}
          start={modal.start}
          accept={accept}
        />
      )}
      {modal?.name === 'event' && (
        <EventForm
          s={s}
          existing={modal.existing}
          initial={modal.item}
          close={close}
          save={async (label, detail, patch) => {
            const ok = await save(label, detail, patch)
            if (ok && patch.events?.length && patch.events.length >= s.events.length)
              choose(patch.events.find((e) => e.id === modal.item.id)?.day ?? day)
            return ok
          }}
          prep={(e) => stage(preparation(s, e))}
          find={(e) =>
            stage(slotPlan(s, { days: week(Math.max(e.day, today)), length: e.duration, entry: e }))
          }
          compare={compare}
        />
      )}
      {modal?.name === 'focus' && (
        <FocusSettings
          s={s}
          day={day}
          save={save}
          close={close}
          plan={(r) => stage(focusPlan(r, day))}
        />
      )}
      {modal?.name === 'links' && (
        <Links
          s={s}
          save={save}
          close={close}
          show={(id) =>
            window.open(s.capabilities.guest + '/book/' + id, '_blank', 'noopener,noreferrer')
          }
          toast={toast}
        />
      )}
      {modal?.name === 'search' && (
        <Modal icon={<Search />} title="Search events" close={close}>
          <div className="stack">
            <input
              aria-label="Search by title, guest or calendar"
              value={query}
              onChange={(ev) => search(ev.target.value)}
              placeholder="Title, guest or calendar"
            />
            <div className="results">
              {results.map((e) => (
                <div className="row" key={e.id}>
                  <small>{dayName(e.day)}</small>
                  <EntryRow
                    e={e}
                    s={s}
                    open={() => {
                      choose(e.day)
                      open(e)
                    }}
                  />
                </div>
              ))}
              {!results.length && <p>No events found. Try a different name.</p>}
            </div>
          </div>
        </Modal>
      )}
      {notice &&
        createPortal(
          <div role={failed ? 'alert' : 'status'} className="toast row">
            {!failed && <Check size={16} />}
            {notice}
            {canUndo && s.canUndo && !modal && (
              <button type="button" onClick={undo}>
                Undo
              </button>
            )}
          </div>,
          (modal && document.querySelector('dialog[open] > div')) || document.body,
        )}
    </div>
  )
}
const container = document.getElementById('root')
if (!container) throw new Error('Missing calendar container.')
const root = createRoot(container)
window.addEventListener('daymark:locked', () => root.render(<PairBrowser />))
async function load() {
  if (location.pathname.startsWith('/book/'))
    return root.render(<Guest id={location.pathname.slice(6)} />)
  try {
    const data = await api.state()
    const failed = location.hash === '#connection-failed'
    if (failed) history.replaceState(null, '', '/')
    const initialDialog: Dialog | undefined = failed
      ? {
          name: 'sync',
          start: 'add',
          issue: 'Connection incomplete. Check your app settings and try again in this browser.',
        }
      : undefined
    root.render(<App data={data} initialDialog={initialDialog} />)
  } catch (error) {
    if (error instanceof ApiError && error.code === Failure.Unauthorized) return
    root.render(
      <div className="guest">
        <h2>Daymark is unavailable</h2>
        <p>Check that your local server is running.</p>
        <button type="button" className="btn primary" onClick={load}>
          Try again
        </button>
      </div>,
    )
  }
}
void load()
