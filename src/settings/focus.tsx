import { useState } from 'react'
import { Caption } from '../fields.tsx'
import { ArrowRight, Headphones, Target, Timer, Clock3, Hourglass, Sun, Sunset } from 'lucide-react'
import {
  type Snapshot,
  week,
  dayName,
  focusTotal,
  lengthText,
  defaultHours,
  focusPlan,
  planningHours,
  clock,
  minutes,
} from '../../shared/calendar/index.ts'
import { Select, Modal } from '../ui.tsx'

import type { Common } from './types.ts'
export function FocusSettings({
  s,
  day,
  close,
  save,
  plan,
}: { day: number; plan: (s: Snapshot) => void } & Common) {
  const [goal, setGoal] = useState(s.goal)
  const [block, setBlock] = useState(s.block)
  const initial = s.hours ?? defaultHours
  const [start, begin] = useState(clock(initial.start))
  const [end, finish] = useState(clock(initial.end))
  const [buffer, setBuffer] = useState(initial.buffer)
  const [preferred, prefer] = useState(initial.preferred)
  const parsed = planningHours.safeParse({
    start: start ? minutes(start) : NaN,
    end: end ? minutes(end) : NaN,
    buffer,
    preferred,
  })
  const patch = { goal, block, hours: parsed.data }
  const changed =
    goal !== s.goal ||
    block !== s.block ||
    buffer !== initial.buffer ||
    preferred !== initial.preferred ||
    start !== clock(initial.start) ||
    end !== clock(initial.end)
  const persist = () =>
    save('Focus rules saved', lengthText(goal) + ' per week · ' + start + '–' + end, patch)
  const days = week(day, 7)
  const total = focusTotal(s, days)
  const preview = parsed.success ? focusPlan({ ...s, ...patch }, day).options.at(-1) : undefined
  const chart = days.map((date) => ({
    date,
    actual: focusTotal(s, [date]),
    extra:
      preview?.changes.reduce((sum, c) => sum + (c.after?.day === date ? c.after.duration : 0), 0) ?? 0,
  }))
  const max = Math.max(60, ...chart.map((d) => d.actual + d.extra))
  const canAdd = chart.reduce((sum, d) => sum + d.extra, 0)
  return (
    <Modal icon={<Headphones />} title="Focus time" close={close}>
      <div className="stack gap12">
        <div className="focusforecast">
          <div className="row">
            <strong className="space">
              {lengthText(total)} <small>of {lengthText(goal)} scheduled</small>
            </strong>
            <small>
              {dayName(days[0], { day: 'numeric', month: 'short' })} –{' '}
              {dayName(days[6], { day: 'numeric', month: 'short' })}
            </small>
          </div>
          <div className="forecastbars">
            {chart.map(({ date, actual, extra }) => (
              <div
                key={date}
                title={lengthText(actual) + ' scheduled · ' + lengthText(extra) + ' available'}
              >
                <div>
                  <i style={{ height: (100 * extra) / max + '%' }} />
                  <i style={{ height: (100 * actual) / max + '%' }} />
                </div>
                <small>{dayName(date, { weekday: 'short' })}</small>
              </div>
            ))}
          </div>
          <div className="row forecastkey">
            <span />
            {total >= goal
              ? 'Goal covered'
              : canAdd
                ? 'Room for ' + lengthText(canAdd) + ' more this week'
                : 'No matching openings this week'}
          </div>
        </div>
        <div className="rulefields">
          <label>
            <Caption icon={Target}>Weekly target</Caption>
            <Select value={goal} onChange={(e) => setGoal(+e.target.value)}>
              {Array.from({ length: 20 }, (_, i) => i + 1).map((hours) => (
                <option key={hours} value={hours * 60}>
                  {hours} {hours === 1 ? 'hour' : 'hours'}
                </option>
              ))}
            </Select>
          </label>
          <label>
            <Caption icon={Timer}>Preferred block length</Caption>
            <Select value={block} onChange={(e) => setBlock(+e.target.value)}>
              {[30, 45, 60, 90, 120, 150, 180].map((m) => (
                <option key={m} value={m}>
                  {lengthText(m)}
                </option>
              ))}
            </Select>
          </label>
          <label>
            <Caption icon={Sun}>Planning starts</Caption>
            <input type="time" value={start} onChange={(e) => begin(e.target.value)} />
          </label>
          <label>
            <Caption icon={Sunset}>Planning ends</Caption>
            <input type="time" value={end} onChange={(e) => finish(e.target.value)} />
          </label>
          <label>
            <Caption icon={Hourglass}>Buffer</Caption>
            <Select aria-label="Buffer" value={buffer} onChange={(e) => setBuffer(+e.target.value)}>
              {[0, 5, 10, 15, 20, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m ? m + ' minutes' : 'None'}
                </option>
              ))}
            </Select>
          </label>
          <label>
            <Caption icon={Clock3}>Prefer focus in</Caption>
            <Select
              aria-label="Prefer focus in"
              value={preferred}
              onChange={(e) => prefer(planningHours.shape.preferred.parse(e.target.value))}
            >
              <option value="any">Any opening</option>
              <option value="morning">Mornings</option>
              <option value="afternoon">Afternoons</option>
            </Select>
          </label>
        </div>
        {!parsed.success && (
          <p role="alert" className="warning">
            Choose at least 30 minutes between start and end on the same day.
          </p>
        )}
        <p className="sub">
          Planning hours and buffers apply to assistant suggestions in {s.zone}. Weekly plans use
          weekdays. Booking links keep their own rules.
        </p>
      </div>
      <div className="actions row">
        <button type="button" className="btn quiet" disabled={!parsed.success} onClick={persist}>
          Save rules
        </button>
        <span className="space" />
        <button
          type="button"
          className="btn action"
          disabled={!parsed.success || !canAdd || total >= goal}
          onClick={async () => {
            if (!parsed.success || (changed && !(await persist()))) return
            plan(changed ? { ...s, ...patch } : s)
          }}
        >
          {total >= goal ? 'Goal covered' : canAdd ? 'Save & review' : 'No openings'}
          <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}
