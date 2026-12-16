import {
  AlarmClock,
  ArrowUpRight,
  CalendarCheck,
  Coffee,
  MessagesSquare,
  Presentation,
} from 'lucide-react'
import {
  bookable,
  clock,
  dayName,
  Limits,
  type LinkSpec,
  type Snapshot,
  localTime,
  unavailable,
} from '../shared/calendar/index.ts'

export function LinkStarters({ create }: { create: (patch: Partial<LinkSpec>) => void }) {
  return (
    <section className="linkstarters">
      {(
        [
          [Coffee, 'Quick intro', 15, 5, false],
          [MessagesSquare, 'Office hours', 30, 10, false],
          [Presentation, 'Strategy session', 60, 15, true],
        ] as const
      ).map(([Icon, name, length, buffer, once]) => (
        <button
          type="button"
          className="stack gap12"
          key={name}
          onClick={() => create({ name, length, buffer, once })}
        >
          <span className="row">
            <Icon size={20} />
            <span className="space" />
            <ArrowUpRight size={15} />
          </span>
          <span className="column">
            <b>{name}</b>
            <small>
              {length} min · {once ? 'One-off' : 'Reusable'}
            </small>
          </span>
        </button>
      ))}
    </section>
  )
}

export function LinkPreview({ s, link }: { s: Snapshot; link: LinkSpec }) {
  const at = localTime(s.zone)
  const down = unavailable(s, link.account)
  const dates = Array.from({ length: Limits.bookingDays }, (_, i) => at.today + i)
  const days = dates.map((day) => ({ day, times: bookable(s, link, day, at) }))
  const first = days.find((d) => d.times.length)
  const count = days.reduce((acc, d) => acc + d.times.length, 0)
  const used = link.once && s.events.some((e) => e.link === link.id)
  return (
    <div className="linkpreview row" aria-live="polite">
      {first ? <CalendarCheck size={19} /> : <AlarmClock size={19} />}
      <span className="column">
        <b>
          {used
            ? 'Already booked'
            : !link.active
              ? 'Link paused'
              : down
                ? 'Check ' + down.name + ' sync'
                : count
                  ? count + ' available starts in two weeks'
                  : 'No times available'}
        </b>
        <small>
          {first
            ? 'First opening · ' + dayName(first.day) + ' at ' + clock(first.times[0]) + ' · ' + s.zone
            : 'Review the meeting length, calendar and hours.'}
        </small>
      </span>
    </div>
  )
}
