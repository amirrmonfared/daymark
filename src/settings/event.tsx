import { useState } from 'react'
import {
  ChevronRight,
  CalendarPlus,
  CalendarDays,
  Clock3,
  Timer,
  UsersRound,
  MapPin,
  AlignLeft,
  Headphones,
  Heart,
  ListChecks,
  WandSparkles,
  Check,
  Globe2,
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
import { Caption } from '../fields.tsx'
import { brandNames, Logo, Select, Modal, IconButton, Detail, EventIcon } from '../ui.tsx'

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
  const [icons, showIcons] = useState(false)
  const [invitees, setInvitees] = useState(initial.guests.join(', '))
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
    <Modal
      icon={existing ? <EventIcon e={e} size={20} /> : <CalendarPlus />}
      title={existing ? (edit ? 'Edit event' : existing.title) : 'New event'}
      close={close}
    >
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
            const guests = invitees
              .split(',')
              .map((g) => g.trim())
              .filter(Boolean)
            const event = { ...e, title: e.title.trim(), guests }
            if (!entrySchema.safeParse(event).success)
              return setError('Review the event fields. Include at most 100 guests.')
            if (guests.length || existing?.guests.length) return compare(event, existing)
            save(
              existing ? 'Event updated' : 'Event added',
              event.title + ' · ' + when(event) + ' · ' + account.name,
              {
                events: [...s.events.filter((x) => x.id !== e.id), event],
              },
            )
          }}
        >
          <div className="eventeditor stack">
            <div className="row titlefield">
              <button
                type="button"
                aria-label="Event icon"
                aria-expanded={icons}
                title="Choose event icon"
                onClick={() => showIcons(!icons)}
                data-tone={e.kind === EventKind.Focus ? 'violet' : account.tone}
              >
                <EventIcon e={e} size={23} />
              </button>
              <input
                aria-label="Title"
                required
                maxLength={120}
                value={e.title}
                placeholder="What are you planning?"
                onChange={(ev) => patch({ title: ev.target.value })}
              />
            </div>
            {icons && (
              <fieldset className="iconpalette" aria-label="Event icons">
                <IconButton
                  label="Automatic"
                  aria-pressed={!e.icon}
                  onClick={() => {
                    patch({ icon: undefined })
                    showIcons(false)
                  }}
                >
                  <WandSparkles />
                </IconButton>
                {entrySchema.shape.icon.unwrap().options.map((icon) => (
                  <IconButton
                    key={icon}
                    label={brandNames[icon]}
                    aria-pressed={e.icon === icon}
                    onClick={() => {
                      patch({ icon })
                      showIcons(false)
                    }}
                  >
                    <Logo name={icon} size={19} />
                  </IconButton>
                ))}
              </fieldset>
            )}
            <fieldset className="typechoice" aria-label="Event type">
              {(
                [
                  [EventKind.Meeting, 'Meeting', UsersRound],
                  [EventKind.Focus, 'Focus', Headphones],
                  [EventKind.Personal, 'Personal', Heart],
                  [EventKind.Task, 'Task', ListChecks],
                ] as const
              ).map(([kind, label, Icon]) => (
                <button
                  type="button"
                  key={kind}
                  aria-pressed={e.kind === kind}
                  onClick={() => patch({ kind, icon: undefined })}
                >
                  <Icon size={15} />
                  {label}
                </button>
              ))}
            </fieldset>
            <div className="fields">
              <label>
                <Caption icon={CalendarDays}>Calendar</Caption>
                <Select
                  aria-label="Calendar"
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
                <Caption icon={Globe2}>Date · {s.zone}</Caption>
                <input
                  aria-label="Date"
                  required
                  type="date"
                  disabled={e.pinned}
                  min="1970-01-01"
                  max="2200-12-31"
                  value={iso(e.day)}
                  onChange={(ev) =>
                    ev.target.value &&
                    patch({ day: dayOffset(new Date(ev.target.value + 'T00:00:00Z')) })
                  }
                />
              </label>
            </div>
            <div className="timefields">
              <label>
                <Caption icon={Clock3}>Start</Caption>
                <input
                  aria-label="Start"
                  required
                  type="time"
                  disabled={e.pinned}
                  value={clock(e.start)}
                  onChange={(ev) => ev.target.value && patch({ start: minutes(ev.target.value) })}
                />
              </label>
              <label>
                <Caption icon={Timer}>Minutes</Caption>
                <input
                  aria-label="Minutes"
                  required
                  type="number"
                  disabled={e.pinned}
                  min={15}
                  max={1440}
                  value={e.duration || ''}
                  onChange={(ev) => patch({ duration: +ev.target.value })}
                />
              </label>
              <div className="presets">
                <small aria-live="polite">
                  {e.duration && e.start + e.duration <= 1440
                    ? 'Ends at ' + clock(e.start + e.duration)
                    : 'Check duration'}
                </small>
                <div className="row">
                  {[15, 30, 45, 60, 90].map((t) => (
                    <button
                      type="button"
                      key={t}
                      aria-label={t + ' minutes'}
                      aria-pressed={e.duration === t}
                      disabled={e.pinned}
                      onClick={() => patch({ duration: t })}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="detailfields">
              <label>
                <UsersRound />
                <input
                  aria-label="Guests"
                  value={invitees}
                  placeholder="Guests · separate with commas"
                  onChange={(ev) => setInvitees(ev.target.value)}
                />
              </label>
              <label>
                <MapPin />
                <input
                  aria-label="Location or meeting link"
                  value={e.place || ''}
                  maxLength={300}
                  onChange={(ev) => patch({ place: ev.target.value })}
                  placeholder="Location or meeting link"
                />
              </label>
              <label>
                <AlignLeft />
                <textarea
                  aria-label="Notes"
                  value={e.note || ''}
                  maxLength={5000}
                  rows={2}
                  placeholder="Add notes or an agenda"
                  onChange={(ev) => patch({ note: ev.target.value })}
                />
              </label>
            </div>
            <small className="row eventowner">
              <Logo name={account.provider} size={16} />
              <span>
                {account.address} · {account.write ? 'Publishes title and time' : 'Saved locally'}
                {description ? ' · Busy on ' + description : ''}
                {(!account.show || (e.kind === EventKind.Focus && !s.focusVisible)) &&
                  ' · Hidden in this view'}
                {invitees.trim() && ' · No invitations sent'}
              </span>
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
              <Check />
              {invitees.trim() || existing?.guests.length ? 'Review change' : 'Save event'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
