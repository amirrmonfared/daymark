import { useState } from 'react'
import { ArrowUp, Undo2 } from 'lucide-react'
import { refinePlan } from '../shared/calendar/refine.ts'
import type { Snapshot, Plan } from '../shared/calendar/index.ts'
import { IconButton } from './ui.tsx'

type Props = {
  s: Snapshot
  plan: Plan
  index: number
  stage: (plan: Plan, index?: number) => void
  input: React.RefObject<HTMLInputElement | null>
}
export function Refinement({ s, plan, index, stage, input }: Props) {
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [previous, remember] = useState<{ plan: Plan; index: number }>()
  function adjust(value: string) {
    const next = refinePlan(s, plan, index, value)
    if (typeof next === 'string') {
      setError(next)
      return
    }
    remember({ plan, index })
    stage(next)
    setDraft('')
    setError('')
    input.current?.focus()
  }
  return (
    <div className="refinement stack gap8">
      <div className="row">
        <strong>Refine plan</strong>
        <span className="space" />
        {previous && (
          <button
            type="button"
            className="link"
            onClick={() => {
              stage(previous.plan, previous.index)
              remember(undefined)
              setError('')
              setDraft('')
            }}
          >
            <Undo2 size={13} />
            Undo refinement
          </button>
        )}
      </div>
      <form
        className="refineform row"
        onSubmit={(e) => {
          e.preventDefault()
          adjust(draft)
        }}
      >
        <input
          ref={input}
          aria-label="Refine plan"
          placeholder="Try “45 min after 2pm”"
          maxLength={200}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <IconButton type="submit" label="Update plan" disabled={!draft.trim()}>
          <ArrowUp />
        </IconButton>
      </form>
      <div className="row quickedits">
        {['Earlier', 'Later', 'Shorter', 'Tomorrow'].map((label) => (
          <button type="button" key={label} onClick={() => adjust(label)}>
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="sub">
          {error}
        </p>
      )}
    </div>
  )
}
