import { api } from './api.ts'
import type { Intent } from '../server/intent.ts'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUp,
  ArrowLeft,
  Check,
  ChevronRight,
  History,
  X,
  RotateCcw,
  Plus,
  Headphones,
  PanelRightClose,
  CheckCircle2,
  ShieldCheck,
  ArrowUpRight,
} from 'lucide-react'
import {
  type Data,
  type Entry,
  type Plan,
  type Message,
  dayName,
  week,
  clock,
  today,
  now,
  when,
  mainAccount,
  focusTotal,
  lengthText,
  alerts,
  minutes,
  ended,
  unavailable,
  messagePlan,
  slotPlan,
  focusPlan,
  validate,
  summary,
  preparation,
  offerTimes,
} from './model.ts'
import { AgentIcon, IconButton, Logo, Dawn, EntryRow } from './ui.tsx'

export type Pane = 'brief' | 'activity' | 'inbox' | 'plan' | 'answer'
export type Answer = {
  title: string
  text: string
  items?: Entry[]
  offer?: { address: string; lines: string[] }
}
type Props = {
  s: Data
  day: number
  pane: Pane
  panel: (p: Pane) => void
  close: () => void
  plan?: Plan
  index: number
  select: (n: number) => void
  stage: (p: Plan) => void
  apply: () => void
  undo: () => void
  open: (e: Entry) => void
  settings: () => void
  links: () => void
  archive: (m: Message) => void
  input: React.RefObject<HTMLInputElement | null>
  answer: Answer
  reply: (answer: Answer) => void
  showCalendar: () => void
  compact: boolean
}
export function Assistant({
  s,
  day,
  pane,
  panel,
  close,
  plan,
  index,
  select,
  stage,
  apply,
  undo,
  open,
  settings,
  links,
  archive,
  input,
  answer,
  reply,
  showCalendar,
  compact,
}: Props) {
  const [draft, setDraft] = useState('')
  const [more, setMore] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    body.current?.scrollTo(0, 0)
    setMore(false)
  }, [pane, plan, answer])
  const scope = week(day, 7)
  const items = s.events.filter((e) => e.day === day).sort((a, b) => a.start - b.start)
  const next = items.find((e) => e.day > today || (e.day === today && e.start >= now))
  const meetings = items.filter((e) => e.kind === 'meeting').length
  const queue = alerts(s)
  const incoming = queue[0]
  const prompt = incoming ? summary(s, incoming) : undefined
  const current = plan?.options[index]
  const urgent = unavailable(s)
  const msg = s.messages.find((m) => m.id === plan?.request)
  const error = current && plan ? validate(s, current.changes, plan.revision) : ''
  const time = focusTotal(s, [day])
  const goal = focusTotal(s, scope)
  const title =
    pane === 'activity'
      ? 'Activity'
      : pane === 'inbox'
        ? 'Inbox'
        : pane === 'plan'
          ? 'Review plan'
          : 'Assistant'
  const [thinking, setThinking] = useState(false)
  async function handle(text: string) {
    const q = text.trim().toLowerCase()
    if (!q || thinking) return
    setMore(false)
    setDraft('')
    const note = (message: string, items?: Entry[]) => reply({ title: text, text: message, items })
    if (/booking link|scheduling link/.test(q)) return links()
    if (/inbox|email|requests/.test(q)) return panel('inbox')
    if (/focus goal|plan (my )?(week|focus)|finish (my )?goal/.test(q)) {
      const target = q.includes('next week') ? today + 7 : day
      if (focusTotal(s, week(target, 7)) >= s.goal) return note('Your weekly focus target is covered.')
      return stage(focusPlan(s, target))
    }
    const request = queue.find((m) => m.sender && q.includes(m.sender.toLowerCase()))
    if (request) return stage(messagePlan(s, request))
    let intent: Intent | null = null
    if (s.capabilities.ai !== 'Local rules') {
      setThinking(true)
      try {
        intent = (await api<{ intent: Intent | null }>('intent', { text })).intent
      } catch {
        return note('I couldn’t reach the local planner. Try again shortly.')
      } finally {
        setThinking(false)
      }
    }
    const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
    const idx = weekdays.findIndex((d) => q.includes(d))
    const key = q.includes('tomorrow')
      ? 'tomorrow'
      : q.includes('today')
        ? 'today'
        : idx !== -1
          ? weekdays[idx]
          : q.includes('next week')
            ? 'next week'
            : q.includes('week')
              ? 'week'
              : intent?.day || 'week'
    const weekday = weekdays.indexOf(key)
    const target = week(today, 7)[weekday]
    const days =
      weekday !== -1
        ? [target < today || q.includes('next ' + key) ? target + 7 : target]
        : key === 'tomorrow'
          ? [today + 1]
          : key === 'today'
            ? [today]
            : key === 'next week'
              ? week(today + 7)
              : week(day)
    const match = q.match(/(\d+(?:\.\d+)?)\s*(h(?:our)?s?|m(?:in(?:ute)?s?)?)\b/)
    const duration = match
      ? Math.round(Number(match[1]) * (match[2].startsWith('h') ? 60 : 1))
      : intent?.minutes || 0
    const exact = q.match(/\b(\d{1,2})(?::(\d{2})\s*([ap]m)?|\s*([ap]m))\b/)
    const suffix = exact?.[3] || exact?.[4]
    const fixed = exact
      ? (suffix ? (Number(exact[1]) % 12) + (suffix === 'pm' ? 12 : 0) : Number(exact[1])) * 60 +
        Number(exact[2] || 0)
      : intent?.time
        ? minutes(intent.time)
        : undefined
    const from =
      fixed ??
      (q.includes('afternoon') || (!q.includes('morning') && intent?.period === 'afternoon') ? 780 : 540)
    const until =
      q.includes('morning') || (!q.includes('afternoon') && intent?.period === 'morning') ? 720 : 1080
    const end = (length: number) => (fixed !== undefined ? Math.min(1440, fixed + length) : until)
    if (
      (suffix && Number(exact?.[1]) > 12) ||
      (duration && duration < 15) ||
      duration > 540 ||
      Number(exact?.[2]) >= 60 ||
      from >= 1440
    )
      return note('Choose a valid start and a duration between 15 minutes and 9 hours.')
    if (/(offer|share|suggest).*times|availability/.test(q) || intent?.action === 'offer') {
      const active = s.links.filter((l) => l.active)
      const link =
        active.find((l) => q.includes(l.name.toLowerCase())) ||
        active.find((l) => l.length === duration) ||
        active[0]
      if (!link) return links()
      if (match && duration !== link.length) return note('Make a scheduling link for that length first.')
      const offers = offerTimes(s, link, days)
      if (!offers.length)
        return note('No times match. Use Check times in Scheduling links to see which rules apply.')
      return reply({
        title: link.name + ' · ' + lengthText(link.length),
        text: 'These options fit your link’s buffers and calendars. No time has been reserved.',
        offer: {
          address: mainAccount(s, link.account).address,
          lines: offers.map((o) => dayName(o.day) + ' · ' + clock(o.start)),
        },
      })
    }
    const found = s.events
      .filter(
        (e) =>
          !ended(e) &&
          (q.includes(e.title.toLowerCase()) || e.title.toLowerCase() === intent?.title?.toLowerCase()),
      )
      .sort((a, b) => a.day - b.day || a.start - b.start)
    const moving = found[0]
    if (
      /move|reschedule|shift/.test(q) ||
      intent?.action === 'move' ||
      intent?.action === 'prep' ||
      (moving && q.includes('prep'))
    ) {
      if (!moving) return note('Use the event title and a day, or select the event on your calendar.')
      if (found.length > 1) return note('Which event do you mean? Select one to plan a change.', found)
      if (q.includes('prep') || intent?.action === 'prep')
        return stage(preparation(s, moving, duration || 30))
      if (moving.pinned) return note('That event is pinned. Open it to see your options.', [moving])
      return stage({
        ...slotPlan(s, days, moving.duration, moving, from, end(moving.duration)),
        fromPrompt: text,
      })
    }
    if (/agenda|brief|what.*(on|next|today)|summar/.test(q) || intent?.action === 'agenda') {
      const list = s.events
        .filter((e) => days.includes(e.day) && (!q.includes('meeting') || e.kind === 'meeting'))
        .sort((a, b) => a.day - b.day || a.start - b.start)
      return note(
        list.length
          ? list.length +
              ' events across ' +
              new Set(list.map((e) => e.account)).size +
              ' calendars. ' +
              lengthText(focusTotal(s, days)) +
              ' of focus time in this period.'
          : 'No events in that period.',
        list,
      )
    }
    const meeting =
      intent?.action === 'create' || (/^(schedule|add|create|book)\b/.test(q) && !q.includes('focus'))
    if (
      meeting ||
      intent?.action === 'focus' ||
      /focus|free|find|block|protect|reserve|time|prep|deep work/.test(q)
    ) {
      const length = duration || (meeting ? 30 : s.block)
      const title = intent?.title || (meeting ? text.trim().slice(0, 120) : 'Focus time')
      const proposal = slotPlan(s, days, length, undefined, from, end(length), title)
      if (meeting) {
        proposal.title = 'Schedule ' + title
        for (const o of proposal.options) o.changes[0].after!.kind = 'meeting'
      }
      return stage({ ...proposal, fromPrompt: text })
    }
    note('Try “Find 90 minutes Friday”, “Offer times for an intro call”, or “Brief me on today”.')
  }
  function message(m: Message) {
    const a = mainAccount(s, m.via)
    return (
      <article className="mail" key={m.id}>
        <div className="row">
          <Logo name={a.provider === 'calendar' ? 'gmail' : 'outlook'} size={18} />
          <strong>{m.sender}</strong>
        </div>
        <small>To {a.address}</small>
        <h3>{m.subject}</h3>
        <p>{m.body}</p>
        <div className="row">
          <button className="btn accentbtn" onClick={() => stage(messagePlan(s, m))}>
            Review plan <ArrowRight />
          </button>
          <button className="link" onClick={() => archive(m)}>
            Dismiss
          </button>
        </div>
      </article>
    )
  }
  return (
    <aside className="assistant" aria-label="Assistant">
      <div className="railhead row">
        {pane !== 'brief' ? (
          <IconButton label="Back to brief" onClick={() => panel('brief')}>
            <ArrowLeft />
          </IconButton>
        ) : (
          <AgentIcon size={22} />
        )}
        <h2>{title}</h2>
        <span className="space" />
        {pane === 'brief' && (
          <IconButton label="Activity" onClick={() => panel('activity')}>
            <History />
          </IconButton>
        )}
        <IconButton label="Close assistant" onClick={close}>
          {compact ? <X /> : <PanelRightClose />}
        </IconButton>
      </div>
      <div className="railscroll" ref={body}>
        {urgent && (
          <div className="warning">
            {urgent.name} is offline. Scheduling is paused.{' '}
            <button className="link" onClick={settings}>
              Check sync
            </button>
          </div>
        )}
        {pane === 'brief' && (
          <>
            <Dawn />
            <div className="greeting">
              <h2>
                {day === today
                  ? 'Good ' +
                    (now < 720 ? 'morning' : now < 1080 ? 'afternoon' : 'evening') +
                    (s.owner === 'My calendar' ? '' : ', ' + s.owner.split(' ')[0])
                  : dayName(day, { weekday: 'long', month: 'short', day: 'numeric' })}
              </h2>
              <p>
                {items.length ? (
                  <>
                    You {day < today ? 'had' : 'have'}{' '}
                    <b>
                      {meetings} meeting{meetings === 1 ? '' : 's'}
                    </b>{' '}
                    and <b>{time ? lengthText(time) : 'no'}</b> {time ? 'of focus time' : 'focus time'}{' '}
                    {day === today ? 'today' : 'on ' + dayName(day, { weekday: 'long' })}.
                  </>
                ) : (
                  'Your calendar is clear. Want to protect some focus time?'
                )}
              </p>
            </div>
            {!s.events.length && (
              <section className="suggestions">
                <div className="insight">
                  <div className="row">
                    <Logo name="calendar" size={18} />
                    <Logo name="outlook" size={18} />
                    <strong>Bring calendars together</strong>
                  </div>
                  <p>
                    Connect an account or import an iCalendar file to plan around existing commitments.
                  </p>
                  <button className="btn action" onClick={settings}>
                    Set up calendars <ArrowRight />
                  </button>
                </div>
              </section>
            )}
            {incoming && (
              <section className="suggestions">
                <div className="railtitle row">
                  Needs review
                  <span className="space" />
                  {queue.length > 0 && (
                    <button className="link subtle" onClick={() => panel('inbox')}>
                      View inbox
                      <ChevronRight size={13} />
                    </button>
                  )}
                </div>
                {incoming && (
                  <div className="insight">
                    <div className="row">
                      <Logo
                        name={mainAccount(s, incoming.via).provider === 'calendar' ? 'gmail' : 'outlook'}
                        size={17}
                      />
                      <strong>{prompt?.title}</strong>
                    </div>
                    <p>{prompt?.body}</p>
                    <button className="btn action" onClick={() => stage(messagePlan(s, incoming))}>
                      Review plan <ArrowRight />
                    </button>
                  </div>
                )}
              </section>
            )}
            {next && (
              <section className="upnext">
                <div className="railtitle row">
                  Up next <span className="space" />
                  <span className="muted">
                    {day === today
                      ? 'In ' + lengthText(next.start - now)
                      : dayName(day, { weekday: 'short' })}
                  </span>
                </div>
                <EntryRow s={s} e={next} open={() => open(next)} />
              </section>
            )}
            <section className="nextgoal">
              {goal < s.goal ? (
                <button className="opportunity row" onClick={() => stage(focusPlan(s, day))}>
                  <span className="badge" data-tone="violet">
                    <Headphones size={17} />
                  </span>
                  <span className="column space">
                    <b>Protect {lengthText(s.goal - goal)} more</b>
                    <small>Reach your weekly focus goal</small>
                  </span>
                  <ChevronRight size={16} />
                </button>
              ) : (
                <p className="row sub">
                  <CheckCircle2 size={16} /> Weekly focus goal covered
                </p>
              )}
              {plan && (
                <button className="btn soft widebtn" onClick={() => panel('plan')}>
                  Resume pending plan
                </button>
              )}
            </section>
          </>
        )}
        {pane === 'answer' && (
          <section className="stack">
            <h2>{answer.title}</h2>
            <p>{answer.text}</p>
            {answer.offer && (
              <div className="stack gap12">
                <div className="quote">
                  <b>Draft availability</b>
                  <p>From {answer.offer.address}</p>
                  <p>Would any of these times work for you? All times are in {s.zone}.</p>
                  {answer.offer.lines.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
                <button className="btn quiet" onClick={links}>
                  Check times and edit links <ArrowRight />
                </button>
                <small>Draft only · Nothing sent</small>
              </div>
            )}
            {answer.items?.map((e) => (
              <div key={e.id}>
                <small>{dayName(e.day)}</small>
                <EntryRow e={e} s={s} open={() => open(e)} />
              </div>
            ))}
          </section>
        )}
        {pane === 'inbox' && (
          <section className="stack">
            <p className="sub">
              Starred and flagged mail from {s.accounts.filter((a) => a.inbox).length} connected inboxes.
              Plans use a 30-minute estimate.
            </p>
            {queue.map(message)}
            {!queue.length && (
              <p>No open requests. Turn on inbox access under Calendars & sync to include an account.</p>
            )}
            <button className="link" onClick={settings}>
              Manage inboxes <ArrowRight size={14} />
            </button>
          </section>
        )}
        {pane === 'plan' && plan && (
          <section className="stack review">
            <div>
              <h2>{plan.title}</h2>
              {plan.fromPrompt && <p className="sub">“{plan.fromPrompt}”</p>}
            </div>
            {msg && (
              <div className="quote">
                <div className="row">
                  <Logo name={mainAccount(s, msg.via).provider === 'calendar' ? 'gmail' : 'outlook'} />
                  <b>{msg.sender}</b>
                </div>
                <p>{msg.body}</p>
              </div>
            )}
            {current ? (
              <>
                {plan.options.length > 1 && (
                  <div className="choices" aria-label="Plan options">
                    {plan.options.map((o, i) => (
                      <button key={i} aria-pressed={i === index} onClick={() => select(i)}>
                        <span className="radio" />
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="changes">
                  {current.changes.map(({ before, after }, i) => {
                    const e = (after || before)!
                    return (
                      <div key={i} className="change">
                        <div className="row">
                          <span
                            className="tonebar"
                            data-tone={e.kind === 'focus' ? 'violet' : mainAccount(s, e.account).tone}
                          />
                          <strong>
                            {before ? (after ? 'Move ' : 'Remove ') : 'Add '}
                            {e.title}
                          </strong>
                        </div>
                        {before && <del>{when(before)}</del>}
                        {after && <b>{when(after)}</b>}
                        <small className="row">
                          <Logo name={mainAccount(s, e.account).provider} size={14} />
                          {mainAccount(s, e.account).address}
                        </small>
                        {e.guests.length > 0 && <small>Guests · {e.guests.join(', ')}</small>}
                      </div>
                    )
                  })}
                </div>
                <p>{current.why}</p>
                {msg && (
                  <details className="draft">
                    <summary>Preview reply</summary>
                    <p>
                      From {mainAccount(s, msg.via).address}
                      <br />
                      To {msg.email}
                    </p>
                    <p>Hi {msg.sender.split(' ')[0]},</p>
                    <p>
                      {when(current.changes.at(-1)!.after!)} {s.zone} time works for me. See you then!
                    </p>
                    <p>{s.owner}</p>
                  </details>
                )}
                {error && <div className="warning">{error}</div>}
                {compact && (
                  <button className="link" onClick={showCalendar}>
                    Compare on calendar <ArrowUpRight size={14} />
                  </button>
                )}
                <div className="stack gap8">
                  <small className="row">
                    <ShieldCheck size={16} />
                    No invitations are sent. Enabled calendars sync after you apply.
                  </small>
                  <button className="btn action widebtn" disabled={!!error} onClick={apply}>
                    <Check />
                    Apply plan
                  </button>
                </div>
              </>
            ) : (
              <p>
                {urgent
                  ? 'Restore the connection to see available times.'
                  : 'No matching slot is free. Try another day, a shorter block or check your focus target.'}
              </p>
            )}
            <button className="btn quiet widebtn" onClick={() => select(-1)}>
              Discard plan
            </button>
          </section>
        )}
        {pane === 'activity' && (
          <section className="stack">
            {!s.history.length ? (
              <p className="sub">
                No changes yet. Applied plans, bookings and calendar updates will appear here.
              </p>
            ) : (
              s.history.map((r, i) => (
                <div className="receipt" key={i}>
                  <div className="row">
                    <CheckCircle2 size={17} />
                    <b>{r.label}</b>
                  </div>
                  <p>{r.detail}</p>
                  {!i && s.canUndo && (
                    <button className="link" onClick={undo}>
                      <RotateCcw size={14} />
                      Undo latest change
                    </button>
                  )}
                </div>
              ))
            )}
            <small>Showing the latest 30 changes. No messages or invitations are sent.</small>
          </section>
        )}
      </div>
      {pane !== 'plan' && (
        <div className="composerwrap">
          {more && (
            <div className="suggestmenu">
              {[
                'Brief me on today',
                'Find 90 minutes Friday',
                'Plan my focus goal',
                'Review my inbox',
                'Offer times for an intro call',
                'Schedule a 30 minute call tomorrow',
              ].map((q) => (
                <button key={q} onClick={() => handle(q)}>
                  {q}
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </div>
          )}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault()
              handle(draft)
            }}
          >
            <input
              ref={input}
              placeholder={thinking ? 'Checking your schedule…' : 'Ask Daymark…'}
              maxLength={800}
              disabled={thinking}
              aria-label="Ask Daymark"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <div className="row">
              <IconButton label="Prompt suggestions" aria-expanded={more} onClick={() => setMore(!more)}>
                <Plus />
              </IconButton>
              <span className="space" />
              <small>{s.capabilities.ai}</small> <kbd>⌘ K</kbd>
              <button
                type="submit"
                className="send"
                aria-label="Ask"
                disabled={thinking || !draft.trim()}
              >
                <ArrowUp />
              </button>
            </div>
          </form>
        </div>
      )}
    </aside>
  )
}
