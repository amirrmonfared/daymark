import { useEffect, useState } from 'react'
import { Caption } from './fields.tsx'
import {
  UserRound,
  Mail,
  CalendarPlus,
  CalendarDays,
  Sun,
  Sunset,
  Clock3,
  Globe2,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react'
import { Mark, Dawn, Select } from './ui.tsx'
import { api, messageOf } from './api.ts'

import type { BookingPage as Page } from '../shared/contracts.ts'
function download(page: Page, start: string, id: string) {
  const utc = (t: number) => new Date(t).toISOString().replaceAll(/[-:]/g, '').split('.')[0] + 'Z'
  const summary = (page.title + ' with ' + page.owner)
    .replaceAll('\\', '\\\\')
    .replace(/[\r\n]/g, ' ')
    .replace(/[,;]/g, '\\$&')
  const text = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Daymark//Bookings//EN',
    'BEGIN:VEVENT',
    'UID:' + id + '@daymark.local',
    'DTSTAMP:' + utc(Date.now()),
    'DTSTART:' + utc(Date.parse(start)),
    'DTEND:' + utc(Date.parse(start) + page.length * 60000),
    'SUMMARY:' + summary,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }))
  link.download = 'booking.ics'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
export function Guest({ id }: { id: string }) {
  const [zone, setZone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone)
  const [page, setPage] = useState<Page>()
  const [error, setError] = useState('')
  const [day, pick] = useState('')
  const [time, select] = useState('')
  const [twelve, setTwelve] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [booked, setBooked] = useState('')
  const [sending, setSending] = useState(false)
  useEffect(() => {
    api
      .availability(id)
      .then(setPage)
      .catch((err) => setError(err.message))
  }, [id])
  const fmt = (at: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(at).toLocaleString('en-GB', { ...opts, timeZone: zone })
  const slots = page?.slots || []
  const key = (t: string) => fmt(t, { day: 'numeric', month: 'long', weekday: 'long' })
  const dates = [...new Map(slots.map((t) => [key(t), t])).entries()]
  const chosen = dates.some(([d]) => d === day) ? day : dates[0]?.[0]
  const clock = (t: string) =>
    fmt(t, { hour: twelve ? 'numeric' : '2-digit', minute: '2-digit', hour12: twelve })
  const range = (start: string) =>
    clock(start) + ' – ' + clock(new Date(Date.parse(start) + (page?.length ?? 0) * 60000).toISOString())
  const available = slots.filter((t) => key(t) === chosen)
  const beforeNoon = (t: string) => Number(fmt(t, { hour: '2-digit', hourCycle: 'h23' })) < 12
  async function refresh() {
    setSending(true)
    try {
      const updated = await api.availability(id)
      setPage(updated)
      select('')
      setError('')
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setSending(false)
    }
  }
  return (
    <div className="guest">
      <div className="guesttop row">
        <Mark />
        <b>Daymark</b>
      </div>
      {!page ? (
        <div className="stack">
          <h2>{error || 'Finding free times…'}</h2>
          {error && (
            <button type="button" className="btn quiet" onClick={refresh} disabled={sending}>
              Refresh times
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="guestbody">
            <section className="guestinfo">
              <Dawn />
              <span className="avatar">
                {page.owner
                  .split(' ')
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase()}
              </span>
              <b>{page.owner}</b>
              <h1>{page.title}</h1>
              <span className="row">
                <Clock3 size={16} /> {page.length} minutes
              </span>
              <span className="row">
                <Globe2 size={16} /> Host · {page.zone}
              </span>
              <label>
                <Caption icon={Globe2}>Your time zone</Caption>
                <Select
                  aria-label="Your time zone"
                  value={zone}
                  onChange={(ev) => {
                    setZone(ev.target.value)
                    pick('')
                  }}
                >
                  {[...new Set([zone, page.zone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].map(
                    (z) => (
                      <option key={z}>{z}</option>
                    ),
                  )}
                </Select>
              </label>
            </section>
            <section className="picker stack">
              {booked ? (
                <>
                  <CheckCircle2 size={34} color="var(--accent)" />
                  <h2>You’re booked</h2>
                  <p>
                    {key(time)} · {range(time)} · {zone}
                  </p>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => download(page, time, booked)}
                  >
                    <CalendarPlus />
                    Add to calendar
                  </button>
                  <small>Save this event now. No email confirmation is sent.</small>
                </>
              ) : error ? (
                <>
                  <h2>{error}</h2>
                  <button type="button" className="link" disabled={sending} onClick={refresh}>
                    Refresh times
                  </button>
                </>
              ) : time ? (
                <form
                  className="stack"
                  onSubmit={async (ev) => {
                    ev.preventDefault()
                    setSending(true)
                    const form = new FormData(ev.currentTarget)
                    try {
                      const result = await api.book(id, {
                        name: String(form.get('name')),
                        email: String(form.get('email')),
                        start: time,
                        rules: page.rules,
                      })
                      setBooked(result.id)
                    } catch (e) {
                      setError(messageOf(e))
                    } finally {
                      setSending(false)
                    }
                  }}
                >
                  <button type="button" className="link" onClick={() => select('')} disabled={sending}>
                    <ArrowLeft size={16} /> Choose another time
                  </button>
                  <div className="slotchoice stack gap8">
                    <h2>{key(time)}</h2>
                    <b className="row">
                      <Clock3 size={16} />
                      {range(time)} · {zone}
                    </b>
                    {page.zone !== zone && (
                      <small>
                        For {page.owner} ·{' '}
                        {new Date(time).toLocaleString('en-GB', {
                          weekday: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: page.zone,
                          hour12: twelve,
                        })}{' '}
                        · {page.zone}
                      </small>
                    )}
                  </div>
                  <label>
                    <Caption icon={UserRound}>Your name</Caption>
                    <input
                      name="name"
                      value={name}
                      onChange={(ev) => setName(ev.target.value)}
                      autoComplete="name"
                      required
                      maxLength={70}
                    />
                  </label>
                  <label>
                    <Caption icon={Mail}>Email address</Caption>
                    <input
                      name="email"
                      value={email}
                      onChange={(ev) => setEmail(ev.target.value)}
                      autoComplete="email"
                      type="email"
                      required
                      maxLength={254}
                    />
                  </label>
                  <small>
                    Your contact details go to the host. You can download the event after booking.
                  </small>
                  <button type="submit" className="btn action" disabled={sending}>
                    Confirm booking <ArrowRight />
                  </button>
                </form>
              ) : dates.length ? (
                <>
                  <div className="row">
                    <h2 className="space">Choose a time</h2>
                    <fieldset className="clockmode" aria-label="Time format">
                      <button type="button" aria-pressed={twelve} onClick={() => setTwelve(true)}>
                        12h
                      </button>
                      <button type="button" aria-pressed={!twelve} onClick={() => setTwelve(false)}>
                        24h
                      </button>
                    </fieldset>
                  </div>
                  <div className="datepick">
                    {dates.map(([date, t]) => (
                      <button
                        type="button"
                        key={date}
                        aria-label={date}
                        aria-pressed={date === chosen}
                        onClick={() => pick(date)}
                      >
                        {fmt(t, { weekday: 'short' })}
                        <b>{fmt(t, { day: 'numeric' })}</b>
                      </button>
                    ))}
                  </div>
                  <div className="row">
                    <CalendarDays size={16} />
                    <b className="space">{chosen}</b>
                    <small>{available.length} open</small>
                  </div>
                  <div className="slotperiods">
                    {([true, false] as const).map((morning) => {
                      const group = available.filter((t) => beforeNoon(t) === morning)
                      if (!group.length) return null
                      const Icon = morning ? Sun : Sunset
                      return (
                        <section key={String(morning)}>
                          <h3 className="row">
                            <Icon size={15} />
                            {morning ? 'Morning' : 'Afternoon & evening'}
                          </h3>
                          <div className="slotgrid">
                            {group.map((t) => (
                              <button
                                type="button"
                                key={t}
                                className="btn quiet"
                                onClick={() => select(t)}
                                title={range(t)}
                              >
                                {clock(t)}
                              </button>
                            ))}
                          </div>
                        </section>
                      )
                    })}
                  </div>
                </>
              ) : (
                <>
                  <h2>No open times</h2>
                  <p>No open times in the next two weeks.</p>
                  <button type="button" className="btn quiet" disabled={sending} onClick={refresh}>
                    Refresh times
                  </button>
                </>
              )}
            </section>
          </div>
          <small>Times shown in {zone}</small>
        </>
      )}
    </div>
  )
}
