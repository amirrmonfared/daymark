import { z } from 'zod'
import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  PanelLeftOpen,
  Plus,
  Search,
  Pin,
  ArrowRight,
  Menu,
} from 'lucide-react'
import {
  type Entry,
  EventKind,
  Provider,
  type Snapshot,
  type Choice,
  dayName,
  date,
  clock,
  range,
  localTime,
  week,
  mainAccount,
  visible,
  updated,
  ended,
  overlap,
  alerts,
  summary,
} from '../shared/calendar/index.ts'
import { IconButton, Select, Logo, EventIcon, Attendees, EntryRow, AgentIcon } from './ui.tsx'

const views = z.enum(['Day', 'Week', '7 days', 'Agenda'])
export type View = z.infer<typeof views>
type Props = {
  s: Snapshot
  day: number
  choose: (d: number) => void
  view: View
  setView: (v: View) => void
  preview?: Choice
  proposed: boolean
  togglePlan: () => void
  open: (e: Entry) => void
  add: (d: number, t?: number) => void
  move: (e: Entry, day: number, t: number) => void
  search: () => void
  incoming?: () => void

  mobile: boolean
  tools: boolean
  menu: () => void
  ask: () => void
  showAsk: boolean
  reveal: () => void
}
export function CalendarView({
  s,
  day,
  choose,
  view,
  setView,
  preview,
  proposed,
  togglePlan,
  open,
  add,
  move,
  search,
  mobile,
  tools,
  menu,
  ask,
  showAsk,
  reveal,
  incoming,
}: Props) {
  const at = localTime(s.zone)
  const { today, now } = at
  const request = alerts(s)[0]
  const decision = request ? summary(s, request) : undefined
  const scroll = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Entry>()
  const [hover, setHover] = useState<{ day: number; start: number }>()
  const days = view === 'Day' ? [day] : week(day, view === 'Week' ? 5 : 7)
  const changed = preview?.changes.flatMap((c) => (c.after ? [c.after.id] : [])) || []
  const before = preview?.changes.flatMap((c) => (c.before ? [c.before] : [])) || []
  const after = proposed && preview ? updated(s.events, preview.changes) : s.events
  const entries = after
    .filter(
      (e) =>
        (visible(s, e) ||
          (!!preview && (changed.includes(e.id) || before.some((o) => o.id === e.id)))) &&
        days.includes(e.day),
    )
    .sort((a, b) => a.day - b.day || a.start - b.start)
  const firstHour = Math.min(8, ...entries.map((e) => Math.floor(e.start / 60)))
  const lastHour = Math.max(19, ...entries.map((e) => Math.ceil((e.start + e.duration) / 60)))
  const step = view === 'Day' ? 1 : 7
  const month = dayName(day, { month: mobile ? 'short' : 'long', year: 'numeric' })
  const anchor = preview && proposed ? preview.changes.find((c) => c.after)?.after : undefined
  const visibleAnchor = anchor && days.includes(anchor.day)
  useEffect(() => {
    const sc = scroll.current
    if (!sc || view === 'Agenda') return
    const unit = sc.querySelector('.hour')?.getBoundingClientRect().height || 76
    const fit = preview?.changes.every(
      (c) => !c.after || ((c.after.start + c.after.duration) / 60 - firstHour) * unit < sc.clientHeight,
    )
    const top =
      anchor && !fit && visibleAnchor ? Math.max(0, (anchor.start / 60 - firstHour - 1) * unit) : 0
    sc.scrollTop = Math.min(sc.scrollHeight - sc.clientHeight, top)
  }, [view, day, firstHour, anchor, visibleAnchor, preview])
  function closest(el: HTMLElement, y: number) {
    const bounds = el.getBoundingClientRect()
    return Math.max(
      firstHour * 60,
      Math.min(
        lastHour * 60 - 15,
        firstHour * 60 +
          Math.round(((y - bounds.top) / bounds.height) * (lastHour - firstHour) * 4) * 15,
      ),
    )
  }
  function position(e: { start: number; duration: number }) {
    return {
      top: 'calc(var(--hour) * ' + (e.start / 60 - firstHour) + ' + 2px)',
      height: 'calc(var(--hour) * ' + e.duration / 60 + ' - 4px)',
    }
  }
  const showPrev = () => choose(day - step)
  const showNext = () => choose(day + step)
  return (
    <section
      className={
        'schedule ' +
        (days.length === 7 ? 'fullweek' : '') +
        ' ' +
        (view === 'Day' ? 'single' : '') +
        (preview ? ' comparing' : '')
      }
      aria-label="Schedule"
    >
      <div className="toolbar row">
        {tools && (
          <IconButton label="Open sidebar" onClick={menu}>
            {mobile ? <Menu /> : <PanelLeftOpen />}
          </IconButton>
        )}
        <h1>{month}</h1>

        {!mobile && (
          <div className="datecontrols row">
            <IconButton label="Previous period" onClick={showPrev}>
              <ChevronLeft />
            </IconButton>
            <button type="button" className="btn quiet" onClick={() => choose(today)}>
              Today
            </button>
            <IconButton label="Next period" onClick={showNext}>
              <ChevronRight />
            </IconButton>
          </div>
        )}
        <span className="space" />
        <IconButton label="Search events" onClick={search}>
          <Search />
        </IconButton>
        {!mobile && (
          <Select
            aria-label="Calendar view"
            value={view}
            onChange={(e) => setView(views.parse(e.target.value))}
          >
            {views.options.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </Select>
        )}
        <button
          type="button"
          className="btn primary create"
          onClick={() => add(day)}
          aria-label="New event"
        >
          <Plus />
          {!mobile && 'New event'}
        </button>
        {showAsk && (
          <IconButton className="aiopen" label="Open assistant" onClick={ask}>
            <AgentIcon size={22} />
          </IconButton>
        )}
      </div>
      {mobile && (
        <div className="mobcontrols row">
          <IconButton label="Previous period" onClick={showPrev}>
            <ChevronLeft />
          </IconButton>
          <button type="button" className="btn quiet" onClick={() => choose(today)}>
            Today
          </button>
          <IconButton label="Next period" onClick={showNext}>
            <ChevronRight />
          </IconButton>
          <span className="space" />
          <Select
            aria-label="Calendar view"
            value={view}
            onChange={(e) => setView(views.parse(e.target.value))}
          >
            <option>Day</option>
            <option>Agenda</option>
          </Select>
        </div>
      )}
      {preview && (
        <div className="planstrip row">
          <button type="button" className="row" onClick={reveal}>
            <AgentIcon />
            Review {preview.changes.length} {preview.changes.length === 1 ? 'change' : 'changes'}
          </button>
          <span className="space" />
          <div className="segment">
            <button type="button" aria-pressed={!proposed} onClick={() => proposed && togglePlan()}>
              Current
            </button>
            <button type="button" aria-pressed={proposed} onClick={() => !proposed && togglePlan()}>
              Proposed
            </button>
          </div>
        </div>
      )}
      {mobile && (
        <div className="daystrip">
          {week(day, 7).map((d) => (
            <button
              type="button"
              key={d}
              aria-current={d === today ? 'date' : undefined}
              aria-pressed={d === day}
              onClick={() => {
                choose(d)
                setView('Day')
              }}
            >
              {dayName(d, { weekday: 'narrow' })}
              <b>{date(d).getUTCDate()}</b>
            </button>
          ))}
        </div>
      )}
      {incoming && decision && (
        <button type="button" className="compactDecision row" onClick={incoming}>
          <Logo
            name={mainAccount(s, request.via).provider === Provider.Google ? 'gmail' : 'outlook'}
            size={18}
          />
          <span className="column space">
            <b>{decision.title}</b>
            <small>{decision.body}</small>
          </span>
          <ChevronRight size={17} />
        </button>
      )}
      {view === 'Agenda' ? (
        <div className="agenda" ref={scroll}>
          {days
            .filter((d) => !mobile || d >= day)
            .map((d) => (
              <section key={d}>
                <div className="row">
                  <h3 className={d === today ? 'accent' : ''}>
                    {d === today ? 'Today · ' : ''}
                    {dayName(d, { weekday: 'long', day: 'numeric', month: 'long' })}
                  </h3>
                  <span className="space" />
                  <IconButton label={'Create event ' + dayName(d)} onClick={() => add(d)}>
                    <Plus />
                  </IconButton>
                </div>
                {entries
                  .filter((e) => e.day === d)
                  .map((e) => (
                    <div
                      key={e.id}
                      className={preview && proposed && changed.includes(e.id) ? 'pending' : ''}
                    >
                      <EntryRow s={s} e={e} open={() => (preview ? reveal() : open(e))} />
                    </div>
                  ))}
                {!entries.some((e) => e.day === d) && <p className="sub">No visible events</p>}
              </section>
            ))}
        </div>
      ) : (
        <>
          <div
            className="dayhead"
            style={{ gridTemplateColumns: 'var(--gutter) repeat(' + days.length + ', minmax(0,1fr))' }}
          >
            <span className="zone" title={s.zone}>
              {
                new Intl.DateTimeFormat('en-GB', { timeZone: s.zone, timeZoneName: 'short' })
                  .formatToParts(date(day))
                  .find((p) => p.type === 'timeZoneName')?.value
              }
            </span>
            {days.map((d) => (
              <button
                type="button"
                key={d}
                className={'dayname ' + (d === today ? 'current' : '')}
                onClick={() => {
                  choose(d)
                  setView('Day')
                }}
              >
                <span>{dayName(d, { weekday: view === 'Day' ? 'long' : 'short' })}</span>
                <strong>{date(d).getUTCDate()}</strong>
              </button>
            ))}
          </div>
          <div className="canvas" ref={scroll}>
            <div
              className="timegrid"
              style={{ gridTemplateColumns: 'var(--gutter) repeat(' + days.length + ', minmax(0,1fr))' }}
            >
              <div className="hours">
                {Array.from({ length: lastHour - firstHour }, (_, i) => firstHour + i).map((hour) => (
                  <div key={hour} className="hour">
                    <span>{clock(hour * 60)}</span>
                  </div>
                ))}
                {days.includes(today) && (
                  <span
                    className="nowtext"
                    style={{ top: 'calc(var(--hour) * ' + (now / 60 - firstHour) + ')' }}
                  >
                    {clock(now)}
                  </span>
                )}
              </div>
              {days.map((d) => {
                const events = entries.filter((e) => e.day === d)
                return (
                  <section
                    aria-label={dayName(d)}
                    key={d}
                    className={
                      'lane ' + (d === today ? 'current' : '') + (d - week(d)[0] > 4 ? ' weekend' : '')
                    }

                    onDragOver={(ev) => {
                      if (drag) {
                        ev.preventDefault()
                        setHover({ day: d, start: closest(ev.currentTarget, ev.clientY) })
                      }
                    }}
                    onDrop={(ev) => {
                      ev.preventDefault()
                      if (drag) move(drag, d, closest(ev.currentTarget, ev.clientY))
                      setHover(undefined)
                      setDrag(undefined)
                    }}
                  >
                    {!preview && (
                      <button
                        type="button"
                        className="lane-add"
                        aria-label={'Add event on ' + dayName(d)}
                        onClick={(ev) => {
                          const lane = ev.currentTarget.parentElement
                          if (lane) add(d, ev.detail === 0 ? undefined : closest(lane, ev.clientY))
                        }}
                      />
                    )}
                    {preview &&
                      proposed &&
                      before
                        .filter((o) => o.day === d)
                        .map((o) => (
                          <div key={o.id} className="ghost" style={position(o)}>
                            <span>{o.title}</span>
                            <ArrowRight size={13} />
                          </div>
                        ))}
                    {events.map((e) => {
                      const isNew = !!preview && proposed && changed.includes(e.id)
                      const parallels = events.filter((o) => overlap(o, e))
                      const width = 100 / parallels.length
                      const pinned = !!e.pinned
                      const small = e.duration <= 45
                      const title = e.title
                      const hint = [
                        title,
                        range(e),
                        mainAccount(s, e.account).name,
                        e.place,
                        e.guests.join(', '),
                      ]
                        .filter(Boolean)
                        .join(' · ')
                      return (
                        <button
                          type="button"
                          key={e.id}
                          title={hint}
                          aria-label={dayName(d) + ' · ' + hint + (isNew ? ' · Proposed' : '')}
                          data-tone={
                            e.kind === EventKind.Focus ? 'violet' : mainAccount(s, e.account).tone
                          }
                          data-id={e.id}
                          className={[
                            'event',
                            small ? 'short' : '',
                            e.duration <= 30 ? 'tiny' : '',
                            e.duration < 30 ? 'micro' : '',
                            isNew ? 'pending' : '',
                            e.kind,
                            drag === e ? 'dragging' : '',
                          ].join(' ')}
                          style={{
                            ...position(e),
                            left: 'calc(' + parallels.indexOf(e) * width + '% + 3px)',
                            width: 'calc(' + width + '% - 6px)',
                          }}
                          draggable={!pinned && !preview && !ended(e, at) && !mobile}
                          onDragStart={(ev) => {
                            ev.dataTransfer.setData('text/plain', e.id)
                            setDrag(e)
                          }}
                          onDragEnd={() => {
                            setHover(undefined)
                            setDrag(undefined)
                          }}
                          onClick={() => (preview ? reveal() : open(e))}
                        >
                          <span className="eventname">
                            {(!e.icon || small) && <EventIcon e={e} size={14} />}
                            <b>{title}</b>
                            {pinned && e.icon && <Pin size={11} />}
                          </span>
                          <span className="eventtime">{range(e)}</span>
                          {!small && e.place && !isNew && <span className="eventplace">{e.place}</span>}
                          {!small && e.icon && (
                            <span className="eventfoot">
                              <EventIcon e={e} size={15} />
                              {e.guests.length > 0 && <Attendees people={e.guests} />}
                            </span>
                          )}
                          {isNew && e.duration >= 60 && !e.icon && (
                            <span className="newmark">Proposed</span>
                          )}
                        </button>
                      )
                    })}
                    {hover?.day === d && drag && (
                      <div
                        className="dragpreview"
                        style={position({ start: hover.start, duration: drag.duration })}
                      >
                        {clock(hover.start)}
                      </div>
                    )}
                    {d === today && (
                      <div
                        className="nowline"
                        style={{ top: 'calc(var(--hour) * ' + (now / 60 - firstHour) + ')' }}
                      />
                    )}
                  </section>
                )
              })}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
