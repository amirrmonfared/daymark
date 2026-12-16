import { InboxPanel } from './inbox.tsx'
import { Offer, Workload } from './insights.tsx'
import { Daylight } from './daylight.tsx'
import { Refinement } from './refinement.tsx'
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
  planError,
  selectedChoice,
  checkedCalendars,
  slotSummary,
  defaultHours,
  explainBrief,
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
  stage: (p: Plan, index?: number) => void
  excluded: ReadonlySet<string>
  toggleBlock: (id: string) => void
  stale: boolean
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
  excluded,
  toggleBlock,
  stale,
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
  const current = stale ? undefined : selectedChoice(plan, index, excluded)
  const duration = current?.changes.reduce((total, c) => total + (c.after?.duration ?? 0), 0) ?? 0
  const projected = duration + (plan?.weekly?.scheduled ?? 0)
  const proposal = current?.changes.at(-1)?.after
  const urgent = unavailable(s)
  const msg = s.messages.find((m) => m.id === plan?.request)
  const error = current && plan ? planError(s, plan, current.changes, at) : ''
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
  const [consent, allowCloud] = useState<string>()
  const [fallback, setFallback] = useState(false)
  const cloud = s.capabilities.remoteAI
  const useCloud = cloud && consent === s.capabilities.ai
  const local = (cloud && !useCloud) || s.capabilities.ai === 'Local rules'
  async function handle(text: string) {
    setFallback(false)
    if (!text.trim() || thinking) return
    setMore(false)
    setDraft('')
    const interpret = local
      ? undefined
      : async (text: string) => {
          setThinking(true)
          try {
            const { intent } = await api.interpret(text, useCloud ? consent : undefined)
            if (!intent) setFallback(true)
            return intent
          } catch {
            setFallback(true)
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
        {fallback && pane !== 'brief' && (
          <small role="status">Model unavailable. Used local rules.</small>
        )}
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
            <Daylight
              s={s}
              day={day}
              at={at}
              stage={stage}
              audit={() => {
                setFallback(false)
                reply({
                  title: 'Week of ' + dayName(scope[0]),
                  text: explainBrief(s, scope, at),
                  week: scope,
                })
              }}
            />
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
            {answer.week && <Workload s={s} days={answer.week} stage={stage} />}
            {answer.offer && (
              <Offer key={answer.offer.lines.join()} offer={answer.offer} zone={s.zone} links={links} />
            )}
            {answer.items?.map((e) => (
              <div key={e.id}>
                <small>{dayName(e.day)}</small>
                <EntryRow e={e} s={s} open={() => open(e)} />
              </div>
            ))}
          </section>
        )}
        {pane === 'inbox' && <InboxPanel s={s} stage={stage} settings={settings} archive={archive} />}
        {pane === 'plan' && stale && (
          <div className="warning" role="alert">
            Your calendar or rules changed. Discard this preview and ask again.
          </div>
        )}
        {pane === 'plan' && plan && !stale && (
          <section className="stack review">
            <div>
              <h2>{plan.title}</h2>
              {plan.slot ? (
                <p className="sub">{slotSummary(s, plan.slot)}</p>
              ) : (
                plan.fromPrompt && <p className="sub">“{plan.fromPrompt}”</p>
              )}
              {plan.weekly && (
                <p className="sub" aria-live="polite">
                  {lengthText(projected)} of {lengthText(plan.weekly.target)} ·{' '}
                  {projected >= plan.weekly.target
                    ? 'Goal covered'
                    : lengthText(plan.weekly.target - projected) + ' still needed'}
                </p>
              )}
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
                  {plan.options[index].changes.map(({ before, after }) => {
                    const e = after || before
                    if (!e) return null
                    const owner = mainAccount(s, e.account)
                    if (plan.weekly)
                      return (
                        <label key={e.id} className="weeklyrow row">
                          <input
                            type="checkbox"
                            checked={!excluded.has(e.id)}
                            onChange={() => toggleBlock(e.id)}
                            aria-label={'Include ' + when(e)}
                          />
                          <span className="space">{when(e)}</span>
                          <small>{lengthText(e.duration)}</small>
                        </label>
                      )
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
                          {owner.name} · {owner.write ? owner.address : 'Local only'}
                        </small>
                        {owner.mirrorTo.length > 0 && (
                          <small>
                            Busy copy → {owner.mirrorTo.map((id) => mainAccount(s, id).name).join(', ')}
                          </small>
                        )}
                        {after && (
                          <small>
                            {checkedCalendars(s, e.account).length} calendars checked
                            {plan.slot && <> · {(s.hours ?? defaultHours).buffer} min planning buffer</>}
                          </small>
                        )}
                        {e.guests.length > 0 && <small>Guests · {e.guests.join(', ')}</small>}
                      </div>
                    )
                  })}
                </div>
                <p className="sub">{current.why}</p>
                {plan.weekly && (
                  <small>
                    On {mainAccount(s, 'work').name} · {current.changes.length} blocks selected
                  </small>
                )}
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
              </>
            ) : (
              <p role="status">
                {plan.reason ??
                  (urgent
                    ? 'Restore the connection to see available times.'
                    : 'No matching slot is free. Try another day or a shorter block.')}
              </p>
            )}
            {plan.slot && <Refinement s={s} plan={plan} index={index} stage={stage} input={input} />}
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
      {pane === 'plan' && (
        <div className="planfooter stack gap8">
          {current && (
            <>
              <small className="row">
                <ShieldCheck size={16} />
                No invitations sent. Sync starts after you apply.
              </small>
              <button
                type="button"
                className="btn action widebtn"
                disabled={!!error || !current.changes.length}
                onClick={apply}
              >
                <Check />
                Apply plan
              </button>
            </>
          )}
          <button type="button" className="btn quiet widebtn" onClick={() => select(-1)}>
            Discard plan
          </button>
        </div>
      )}
      {pane !== 'plan' && (
        <div className="composerwrap">
          {more && (
            <div className="suggestmenu">
              {[
                'How much focus time do I have this week?',
                'Am I free tomorrow afternoon?',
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
          {cloud && (
            <label className="row cloudopt">
              <input
                type="checkbox"
                checked={useCloud}
                disabled={thinking}
                onChange={(e) => allowCloud(e.target.checked ? s.capabilities.ai : undefined)}
              />
              Send my typed requests to {s.capabilities.ai}
            </label>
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
              <small>{local ? 'Local rules' : s.capabilities.ai}</small> <kbd>⌘ K</kbd>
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
