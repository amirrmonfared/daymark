import { useState } from 'react'
import { ArrowRight, Copy, Check, Headphones } from 'lucide-react'
import {
  briefing,
  dayName,
  focusPlan,
  focusTotal,
  lengthText,
  localTime,
  type Snapshot,
  type Plan,
} from '../shared/calendar/index.ts'
import type { Answer } from '../shared/calendar/requests.ts'

export function Workload({ s, days, stage }: { s: Snapshot; days: number[]; stage: (p: Plan) => void }) {
  const at = localTime(s.zone)
  const daily = days.map((day) => ({ day, ...briefing(s, [day], at) }))
  const max = Math.max(60, ...daily.map((d) => d.covered + d.focus))
  const gap = s.goal - focusTotal(s, days)
  return (
    <div className="workload stack">
      <div className="row legend">
        <i />
        Meetings
        <i />
        Focus
      </div>
      {daily.map((d) => (
        <div key={d.day} className="row workloadrow">
          <span>{dayName(d.day, { weekday: 'short' })}</span>
          <span
            className="space"
            title={lengthText(d.covered) + ' meetings · ' + lengthText(d.focus) + ' focus'}
          >
            <i style={{ width: (100 * d.covered) / max + '%' }} />
            <i style={{ width: (100 * d.focus) / max + '%' }} />
          </span>
          <small>{lengthText(d.covered + d.focus)}</small>
        </div>
      ))}
      {gap > 0 && (
        <button type="button" className="btn soft" onClick={() => stage(focusPlan(s, days[0]))}>
          <Headphones />
          Plan remaining focus <ArrowRight />
        </button>
      )}
    </div>
  )
}

export function Offer({
  offer,
  zone,
  links,
}: {
  offer: NonNullable<Answer['offer']>
  zone: string
  links: () => void
}) {
  const [copied, result] = useState('')
  const draft = [
    'Would any of these times work for you? All times are in ' + zone + '.',
    ...offer.lines,
  ].join('\n')
  return (
    <div className="stack gap12">
      <div className="quote">
        <b>Draft availability</b>
        <p>From {offer.address}</p>
        <p className="offerdraft">{draft}</p>
      </div>
      <button
        type="button"
        className="btn action"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(draft)
            result('Copied')
          } catch {
            result('Select the draft above to copy it.')
          }
        }}
      >
        {copied === 'Copied' ? <Check /> : <Copy />}Copy times
      </button>
      <small role="status">{copied || 'Draft only'} · Nothing sent</small>
      <button type="button" className="link" onClick={links}>
        Check times and edit links <ArrowRight size={14} />
      </button>
    </div>
  )
}
