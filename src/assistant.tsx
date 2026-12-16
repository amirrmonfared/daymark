import { api } from './api.ts'
import { resolveRequest, Result, type Answer } from '../shared/calendar/requests.ts'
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
  EventKind,
  Provider,
  type Entry,
  type Plan,
  type Message,
  dayName,
  week,
  localTime,
  when,
  mainAccount,
  focusTotal,
  lengthText,
  alerts,
  unavailable,
  messagePlan,
  focusPlan,
  validate,
  summary,
} from '../shared/calendar/index.ts'
import { AgentIcon, IconButton, Logo, Dawn, EntryRow } from './ui.tsx'

export type Pane = 'brief' | 'activity' | 'inbox' | 'plan' | 'answer'
export type { Answer } from '../shared/calendar/requests.ts'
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
  const at = localTime(s.zone)
  const { today, now } = at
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
  const meetings = items.filter((e) => e.kind === EventKind.Meeting).length
  const queue = alerts(s)
  const incoming = queue[0]
  const prompt = incoming ? summary(s, incoming) : undefined
  const current = plan?.options[index]
  const proposal = current?.changes.at(-1)?.after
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
    if (!text.trim() || thinking) return
    setMore(false)
    setDraft('')
    const interpret =
      s.capabilities.ai === 'Local rules'
        ? undefined
        : async (text: string) => {
            setThinking(true)
            try {
              return (await api.interpret(text)).intent
            } catch {
              return null
            } finally {
              setThinking(false)
            }
          }
    const result = await resolveRequest({ schedule: s, day, text, at, interpret })
    switch (result.type) {
      case Result.Plan:
        return stage(result.plan)
      case Result.Answer:
        return reply(result.answer)
      case Result.Inbox:
        return panel('inbox')
      case Result.Links:
        return links()
    }
  }
  function message(m: Message) {
    const a = mainAccount(s, m.via)
    return (
      <article className="mail" key={m.id}>
        <div className="row">
          <Logo name={a.provider === Provider.Google ? 'gmail' : 'outlook'} size={18} />
          <strong>{m.sender}</strong>
        </div>
        <small>To {a.address}</small>
        <h3>{m.subject}</h3>
        <p>{m.body}</p>
        <div className="row">
          <button type="button" className="btn accentbtn" onClick={() => stage(messagePlan(s, m))}>
            Review plan <ArrowRight />
          </button>
          <button type="button" className="link" onClick={() => archive(m)}>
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
            <button type="button" className="link" onClick={settings}>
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
                  <button type="button" className="btn action" onClick={settings}>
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
                    <button type="button" className="link subtle" onClick={() => panel('inbox')}>
                      View inbox
                      <ChevronRight size={13} />
                    </button>
                  )}
                </div>
                {incoming && (
                  <div className="insight">
                    <div className="row">
                      <Logo
                        name={
                          mainAccount(s, incoming.via).provider === Provider.Google ? 'gmail' : 'outlook'
                        }
                        size={17}
                      />
                      <strong>{prompt?.title}</strong>
                    </div>
                    <p>{prompt?.body}</p>
                    <button
                      type="button"
                      className="btn action"
                      onClick={() => stage(messagePlan(s, incoming))}
                    >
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
                <button
                  type="button"
                  className="opportunity row"
                  onClick={() => stage(focusPlan(s, day))}
                >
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
                <button type="button" className="btn soft widebtn" onClick={() => panel('plan')}>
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
                <button type="button" className="btn quiet" onClick={links}>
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
            <button type="button" className="link" onClick={settings}>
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
                  <Logo
                    name={mainAccount(s, msg.via).provider === Provider.Google ? 'gmail' : 'outlook'}
                  />
                  <b>{msg.sender}</b>
                </div>
                <p>{msg.body}</p>
              </div>
            )}
            {current ? (
              <>
                {plan.options.length > 1 && (
                  <fieldset className="choices" aria-label="Plan options">
                    {plan.options.map((o, i) => (
                      <button
                        type="button"
                        key={o.label}
                        aria-pressed={i === index}
                        onClick={() => select(i)}
                      >
                        <span className="radio" />
                        {o.label}
                      </button>
                    ))}
                  </fieldset>
                )}
                <div className="changes">
                  {current.changes.map(({ before, after }) => {
                    const e = after || before
                    if (!e) return null
                    return (
                      <div key={e.id} className="change">
                        <div className="row">
                          <span
                            className="tonebar"
                            data-tone={
                              e.kind === EventKind.Focus ? 'violet' : mainAccount(s, e.account).tone
                            }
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
                {msg && proposal && (
                  <details className="draft">
                    <summary>Preview reply</summary>
                    <p>
                      From {mainAccount(s, msg.via).address}
                      <br />
                      To {msg.email}
                    </p>
                    <p>Hi {msg.sender.split(' ')[0]},</p>
                    <p>
                      {when(proposal)} {s.zone} time works for me. See you then!
                    </p>
                    <p>{s.owner}</p>
                  </details>
                )}
                {error && <div className="warning">{error}</div>}
                {compact && (
                  <button type="button" className="link" onClick={showCalendar}>
                    Compare on calendar <ArrowUpRight size={14} />
                  </button>
                )}
                <div className="stack gap8">
                  <small className="row">
                    <ShieldCheck size={16} />
                    No invitations are sent. Enabled calendars sync after you apply.
                  </small>
                  <button
                    type="button"
                    className="btn action widebtn"
                    disabled={!!error}
                    onClick={apply}
                  >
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
            <button type="button" className="btn quiet widebtn" onClick={() => select(-1)}>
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
                <div className="receipt" key={r.at + r.label}>
                  <div className="row">
                    <CheckCircle2 size={17} />
                    <b>{r.label}</b>
                  </div>
                  <p>{r.detail}</p>
                  {!i && s.canUndo && (
                    <button type="button" className="link" onClick={undo}>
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
                <button type="button" key={q} onClick={() => handle(q)}>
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
