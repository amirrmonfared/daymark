import { useState } from 'react'
import {
  ChevronRight,
  LockKeyhole,
  Trash2,
  Pin,
  PinOff,
  Edit3,
  NotebookPen,
  CalendarClock,
} from 'lucide-react'
import {
  type Entry,
  EventKind,
  entrySchema,
  mainAccount,
  iso,
  dayOffset,
  clock,
  when,
  minutes,
  validate,
  revision,
  ended,
  localTime,
} from '../../shared/calendar/index.ts'
import { brandNames, Logo, Select, Modal, IconButton, Detail } from '../ui.tsx'

import type { Common } from './types.ts'
export function EventForm({
  s,
  existing,
  initial,
  close,
  save,
  find,
  prep,
  compare,
}: Common & {
  prep: (e: Entry) => void
  existing?: Entry
  initial: Entry
  find: (e: Entry) => void
  compare: (e: Entry, old?: Entry) => void
}) {
  const [e, set] = useState(initial)
  const [edit, setEdit] = useState(!existing)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [rev] = useState(() => revision(s))
  const account = mainAccount(s, e.account)
  const patch = (p: Partial<Entry>) => {
    set({ ...e, ...p })
    setError('')
  }
  const description = account.mirrorTo.map((id) => mainAccount(s, id).name).join(', ')
  return (
    <Modal title={existing ? (edit ? 'Edit event' : existing.title) : 'New event'} close={close}>
      {!edit && existing ? (
        <>
          <div className="stack">
            <Detail event={existing} s={s} />
            {description && (
              <div className="projection">
                <div className="row">
                  <LockKeyhole size={15} />
                  Busy on {description}
                </div>
                <small>Only the occupied time is mirrored.</small>
              </div>
            )}
            <div className="buttonlist">
              {existing.kind === EventKind.Meeting && !ended(existing, localTime(s.zone)) && (
                <button type="button" onClick={() => prep(existing)}>
                  <NotebookPen />
                  Plan 30 minutes of prep <ChevronRight />
                </button>
              )}
              {!existing.external && !ended(existing, localTime(s.zone)) && (
                <button type="button" disabled={e.pinned} onClick={() => find(existing)}>
                  <CalendarClock />
                  Find another time <ChevronRight />
                </button>
              )}
              {!existing.external && (
                <button
                  type="button"
                  onClick={() =>
                    save(e.pinned ? 'Event unpinned' : 'Event pinned', e.title + ' · ' + when(e), {
                      events: s.events.map((x) => (x.id === e.id ? { ...e, pinned: !e.pinned } : x)),
                    })
                  }
                >
                  {e.pinned ? <PinOff /> : <Pin />}
                  {e.pinned ? 'Unpin event' : 'Pin this time'}
                  <ChevronRight />
                </button>
              )}
            </div>
          </div>
          <div className="row actions">
            {existing.external ? (
              <small>Edit this event on its original calendar.</small>
            ) : !confirm ? (
              <>
                <IconButton label="Delete event" onClick={() => setConfirm(true)}>
                  <Trash2 />
                </IconButton>
                <span className="space" />
                <button type="button" className="btn primary" onClick={() => setEdit(true)}>
                  <Edit3 />
                  Edit
                </button>
              </>
            ) : (
              <>
                <span className="space">Delete event?</span>
                <button type="button" className="btn quiet" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn danger"
                  onClick={() =>
                    save('Event removed', e.title + ' · ' + when(e), {
                      events: s.events.filter((x) => x.id !== e.id),
                    })
                  }
                >
                  Delete
                </button>
              </>
            )}
          </div>
        </>
      ) : (
        <form
          onSubmit={(ev) => {
            ev.preventDefault()
            const v = validate(s, [{ before: existing, after: e }], rev)
            if (v) return setError(v)
            const event = { ...e, title: e.title.trim() }
            if (e.guests.length || existing?.guests.length) return compare(event, existing)
            save(
              existing ? 'Event updated' : 'Event added',
              event.title + ' · ' + when(event) + ' · ' + account.name,
              {
                events: [...s.events.filter((x) => x.id !== e.id), event],
                accounts: s.accounts.map((a) => (a.id === event.account ? { ...a, show: true } : a)),
                ...(e.kind === EventKind.Focus ? { focusVisible: true } : {}),
              },
            )
          }}
        >
          <div className="stack gap12">
            <label>
              Title
              <input
                required
                maxLength={120}
                value={e.title}
                placeholder="What are you planning?"
                onChange={(ev) => patch({ title: ev.target.value })}
              />
            </label>
            <div className="fields">
              <label>
                Calendar
                <Select
                  value={e.account}
                  disabled={!!existing}
                  onChange={(ev) => patch({ account: ev.target.value })}
                >
                  {s.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                Type
                <Select
                  value={e.kind}
                  onChange={(ev) =>
                    patch({
                      kind: entrySchema.shape.kind.parse(ev.target.value),
                      icon: undefined,
                    })
                  }
                >
                  <option value={EventKind.Meeting}>Meeting</option>
                  <option value={EventKind.Focus}>Focus time</option>
                  <option value={EventKind.Personal}>Personal</option>
                  <option value={EventKind.Task}>Task</option>
                </Select>
              </label>
            </div>
            <label>
              Date in {s.zone}
              <input
                required
                type="date"
                disabled={e.pinned}
                min="1970-01-01"
                max="2200-12-31"
                value={iso(e.day)}
                onChange={(ev) =>
                  ev.target.value && patch({ day: dayOffset(new Date(ev.target.value + 'T00:00:00Z')) })
                }
              />
            </label>
            <div className="fields">
              <label>
                Start
                <input
                  required
                  type="time"
                  disabled={e.pinned}
                  value={clock(e.start)}
                  onChange={(ev) => ev.target.value && patch({ start: minutes(ev.target.value) })}
                />
              </label>
              <label>
                Minutes
                <input
                  required
                  type="number"
                  disabled={e.pinned}
                  min={15}
                  max={1440}
                  value={e.duration || ''}
                  onChange={(ev) => patch({ duration: +ev.target.value })}
                />
              </label>
            </div>
            <label>
              Event icon
              <Select
                value={e.icon || ''}
                onChange={(ev) =>
                  patch({ icon: entrySchema.shape.icon.parse(ev.target.value || undefined) })
                }
              >
                <option value="">Automatic</option>
                {Object.entries(brandNames).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Guests
              <input
                value={e.guests.join(',')}
                placeholder="Names or emails · no invites sent"
                onChange={(ev) => patch({ guests: ev.target.value ? ev.target.value.split(',') : [] })}
              />
            </label>
            <label>
              Location or meeting link
              <input
                value={e.place || ''}
                maxLength={300}
                onChange={(ev) => patch({ place: ev.target.value })}
                placeholder="Office or https://…"
              />
            </label>
            <label>
              Notes
              <input
                value={e.note || ''}
                placeholder="Add context"
                onChange={(ev) => patch({ note: ev.target.value })}
              />
            </label>
            <small className="row">
              <Logo name={account.provider} />
              {account.address} · {account.write ? 'Publishes title and time' : 'Saved locally'}
            </small>
            {error && (
              <div role="alert" className="warning">
                {error}
              </div>
            )}
          </div>
          <div className="row actions">
            <span className="space" />
            <button type="button" className="btn quiet" onClick={close}>
              Cancel
            </button>
            <button type="submit" className="btn primary">
              {e.guests.length || existing?.guests.length ? 'Review change' : 'Save event'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
