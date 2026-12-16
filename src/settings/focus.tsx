import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { type Snapshot, week, dayName, focusTotal, lengthText } from '../../shared/calendar/index.ts'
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
            {Array.from({ length: 20 }, (_, i) => i + 1).map((hours) => (
              <option key={hours} value={hours * 60}>
                {hours} {hours === 1 ? 'hour' : 'hours'}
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
          type="button"
          className="btn quiet"
          onClick={() => save('Focus rules saved', lengthText(goal) + ' per week', { goal, block })}
        >
          Save rules
        </button>
        <span className="space" />
        <button
          type="button"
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
