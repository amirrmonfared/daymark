import { ArrowUpRight, Headphones } from 'lucide-react'
import {
  briefing,
  clock,
  dayName,
  EventKind,
  lengthOf,
  lengthText,
  mainAccount,
  monday,
  slotPlan,
  type CalendarTime,
  type Snapshot,
  type Plan,
} from '../shared/calendar/index.ts'

type Props = { s: Snapshot; day: number; at: CalendarTime; stage: (p: Plan) => void; audit: () => void }
export function Daylight({ s, day, at, stage, audit }: Props) {
  const b = briefing(s, [day], at)
  const { hours, windows, entries, overlaps } = b
  const position = (t: number) =>
    100 * Math.min(1, Math.max(0, (t - hours.start) / (hours.end - hours.start))) + '%'
  const span = (start: number, end: number) => ({
    left: position(start),
    right: 'calc(100% - ' + position(end) + ')',
  })
  const upcoming = Array.from({ length: 7 }, (_, i) => Math.max(day, at.today) + i + 1).filter(
    (d) => d - monday(d) < 5,
  )
  const best =
    b.best ??
    (day >= at.today && !b.offline
      ? briefing(s, upcoming, at).windows.find((g) => lengthOf(g) >= s.block)
      : undefined)
  const length = best ? Math.min(s.block, Math.floor(lengthOf(best) / 15) * 15) : 0
  return (
    <section className="daylight" aria-label="Planning hours">
      <div className="railtitle row">
        <span className="space">
          {b.offline
            ? 'Availability paused'
            : day < at.today
              ? 'Day in review'
              : day === at.today && at.now >= hours.end
                ? 'After hours'
                : b.free
                  ? lengthText(b.free) + ' open'
                  : 'No openings'}
        </span>
        <button type="button" className="link" onClick={audit}>
          Week in review <ArrowUpRight size={13} />
        </button>
      </div>
      <div className="dayline" aria-hidden="true">
        {windows.map((w) => (
          <i key={w.start} className="openperiod" style={span(w.start, w.end)} />
        ))}
        {entries
          .filter((e) => e.start < hours.end && e.start + e.duration > hours.start)
          .map((e) => (
            <i
              key={e.id}
              data-tone={e.kind === EventKind.Focus ? 'violet' : mainAccount(s, e.account).tone}
              style={span(e.start, e.start + e.duration)}
            />
          ))}
        {day === at.today && at.now > hours.start && at.now < hours.end && (
          <i className="marker" style={{ left: position(at.now) }} />
        )}
      </div>
      <div className="dayticks row">
        <span>{clock(hours.start)}</span>
        <span>
          {b.count} calendar{b.count === 1 ? '' : 's'} checked
        </span>
        <span>{clock(hours.end)}</span>
      </div>
      {overlaps > 0 && <p className="sub">{lengthText(overlaps)} of overlapping meetings.</p>}
      {best && length > 0 && (
        <button
          type="button"
          className="bestgap row"
          onClick={() =>
            stage(slotPlan(s, { days: [best.day], length, from: best.start, until: best.end, at }))
          }
        >
          <Headphones size={17} />
          <span className="column space">
            <b>Protect {lengthText(length)}</b>
            <small>
              {best.day === day ? 'Longest opening' : dayName(best.day, { weekday: 'short' })} ·{' '}
              {clock(best.start)}–{clock(best.end)}
            </small>
          </span>
          <ArrowUpRight size={16} />
        </button>
      )}
    </section>
  )
}
