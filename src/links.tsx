import { useState } from 'react'
import { Caption, SwitchRow } from './fields.tsx'
import { LinkStarters, LinkPreview } from './link-preview.tsx'
import {
  Link2,
  UserRound,
  Timer,
  Hourglass,
  Sun,
  Sunset,
  Ticket,
  Radio,
  CalendarClock,
  Pause,
  Play,
  ArrowLeft,
  Plus,
  Copy,
  Eye,
  Pencil,
  Check,
  LockKeyhole,
  SearchCheck,
} from 'lucide-react'
import {
  type LinkSpec,
  type Data,
  bookable,
  rejection,
  clock,
  dayName,
  minutes,
  mainAccount,
  unavailable,
  localTime,
  uid,
} from '../shared/calendar/index.ts'
import { Logo, Modal, Select, Toggle, IconButton } from './ui.tsx'
import type { Save } from './settings/index.ts'

type Props = { s: Data; save: Save; close: () => void }
export function Links({
  s,
  close,
  save,
  show,
  toast,
}: Props & { show: (id: string) => void; toast: (t: string) => void }) {
  const at = localTime(s.zone)
  const { today, now } = at
  const [earlier, showEarlier] = useState(false)
  const [diagnose, inspect] = useState<LinkSpec>()
  const [selectedDay, pickDay] = useState(today)
  const [form, setForm] = useState<LinkSpec>()
  const [copy, setCopy] = useState('')
  const [error, setError] = useState('')
  function create(patch: Partial<LinkSpec> = {}) {
    setForm({
      id: uid(),
      name: '',
      account: 'work',
      length: 30,
      buffer: 15,
      from: 540,
      until: 1020,
      once: false,
      active: true,
      ...patch,
    })
    setError('')
    setCopy('')
  }
  const change = (p: Partial<LinkSpec>) => {
    if (form) setForm({ ...form, ...p })
    setError('')
  }
  const used = (l: LinkSpec) => l.once && s.events.some((e) => e.link === l.id)
  if (diagnose) {
    const l = diagnose
    const a = mainAccount(s, l.account)
    const slots = Array.from({ length: 48 }, (_, i) => i * 30).filter(
      (t) => t >= l.from && t + l.length <= l.until,
    )
    const past = slots.filter((t) => selectedDay === today && t < now + 60)
    const open = bookable(s, l, selectedDay).length
    return (
      <Modal icon={<CalendarClock />} title="Check availability" close={close} wide>
        <div className="stack gap12">
          <div className="row">
            <button type="button" className="link" onClick={() => inspect(undefined)}>
              <ArrowLeft size={15} />
              All links
            </button>
            <span className="space" />
            <small className="row">
              <LockKeyhole size={13} />
              Only you see the reasons
            </small>
          </div>
          <div className="projection stack gap8">
            <div className="row">
              <Logo name={a.provider} size={19} />
              <strong>{l.name}</strong> · {l.length} min
            </div>
            <small>Organizer · {a.address}</small>
            <small>
              Checks{' '}
              {s.accounts
                .filter((x) => x.checks || x.id === a.id)
                .map((x) => x.name)
                .join(', ')}{' '}
              and Busy copies · {l.buffer} min buffer · 1 hour notice
            </small>
          </div>
          <div className="row">
            <Select
              aria-label="Availability date"
              value={selectedDay}
              onChange={(ev) => pickDay(+ev.target.value)}
            >
              {Array.from({ length: 14 }, (_, i) => today + i).map((date) => (
                <option key={date} value={date}>
                  {dayName(date)} · {s.zone}
                </option>
              ))}
            </Select>
            <span className="space" />
            <b>{open} available</b>
          </div>
          <div className="diagnostics">
            {!!past.length && (
              <button type="button" className="link subtle" onClick={() => showEarlier(!earlier)}>
                {earlier ? 'Hide' : 'Show'} {past.length} earlier starts · 1 hour notice required
              </button>
            )}
            {slots
              .filter((t) => earlier || !past.includes(t))
              .map((t) => {
                const reason = rejection(s, l, selectedDay, t)
                return (
                  <div key={t} className={'row ' + (reason ? '' : 'eligible')}>
                    <b>{clock(t)}</b>
                    <span>{reason || 'Available to guests'}</span>
                    {!reason && <Check size={16} />}
                  </div>
                )
              })}
            {!slots.length && <p>No half-hour start time fits this window.</p>}
          </div>
          <div className="row">
            <button
              type="button"
              className="btn quiet"
              onClick={() => {
                setForm(l)
                inspect(undefined)
                setError('')
              }}
            >
              <Pencil />
              Edit rules
            </button>
            <span className="space" />
            <button type="button" className="btn primary" onClick={() => show(l.id)}>
              <Eye />
              Guest view
            </button>
          </div>
        </div>
      </Modal>
    )
  }
  return (
    <Modal
      icon={<Link2 />}
      title={form ? 'Link settings' : 'Scheduling links'}
      close={close}
      wide={!form}
    >
      {form ? (
        <form
          onSubmit={async (ev) => {
            ev.preventDefault()
            if (!form.name.trim() || form.until - Math.ceil(form.from / 30) * 30 < form.length)
              return setError('Use a name and a window that fits the meeting on a half-hour start.')
            const ok = await save(
              'Link saved',
              form.name + ' · ' + mainAccount(s, form.account).address,
              {
                links: [...s.links.filter((l) => l.id !== form.id), { ...form, name: form.name.trim() }],
              },
            )
            if (ok) setForm(undefined)
          }}
        >
          <div className="stack gap12">
            <label>
              <Caption icon={Link2}>Meeting name</Caption>
              <input
                placeholder="e.g. Founder office hours"
                value={form.name}
                required
                maxLength={70}
                onChange={(ev) => change({ name: ev.target.value })}
              />
            </label>
            <label>
              <Caption icon={UserRound}>Organizer and destination</Caption>
              <Select value={form.account} onChange={(ev) => change({ account: ev.target.value })}>
                {s.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.address}
                  </option>
                ))}
              </Select>
            </label>
            <div className="fields">
              <label>
                <Caption icon={Timer}>Duration</Caption>
                <Select value={form.length} onChange={(ev) => change({ length: +ev.target.value })}>
                  {[15, 20, 30, 45, 60, 90].map((t) => (
                    <option key={t} value={t}>
                      {t} min
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                <Caption icon={Hourglass}>Buffer each side</Caption>
                <Select value={form.buffer} onChange={(ev) => change({ buffer: +ev.target.value })}>
                  {[0, 5, 10, 15, 20, 30].map((t) => (
                    <option key={t} value={t}>
                      {t} min
                    </option>
                  ))}
                </Select>
              </label>
            </div>
            <div className="fields">
              <label>
                <Caption icon={Sun}>Weekdays from</Caption>
                <input
                  type="time"
                  required
                  value={clock(form.from)}
                  onChange={(ev) => ev.target.value && change({ from: minutes(ev.target.value) })}
                />
              </label>
              <label>
                <Caption icon={Sunset}>Until ({s.zone})</Caption>
                <input
                  type="time"
                  required
                  value={clock(form.until)}
                  onChange={(ev) => ev.target.value && change({ until: minutes(ev.target.value) })}
                />
              </label>
            </div>
            <div className="options">
              <SwitchRow
                icon={Ticket}
                label="Single use"
                hint="Close this link after the first booking."
              >
                <Toggle on={form.once} label="Single use" act={() => change({ once: !form.once })} />
              </SwitchRow>
              <SwitchRow icon={Radio} label="Accept bookings">
                <Toggle
                  on={form.active}
                  label="Link active"
                  act={() => change({ active: !form.active })}
                />
              </SwitchRow>
            </div>
            <LinkPreview s={s} link={form} />
            <small>
              1 hour minimum notice · Half-hour starts · Checks{' '}
              {s.accounts
                .filter((a) => a.checks || a.id === form.account)
                .map((a) => a.name)
                .join(', ')}{' '}
              and their Busy copies.
            </small>
            {error && <div className="warning">{error}</div>}
          </div>
          <div className="actions row">
            <button type="button" className="btn quiet" onClick={() => setForm(undefined)}>
              Back
            </button>
            <span className="space" />
            <button type="submit" className="btn primary">
              Save link
            </button>
          </div>
        </form>
      ) : (
        <div className="stack">
          <div className="row linkintro">
            <p className="sub space">
              {s.links.length
                ? 'Share a time, check availability or pause bookings.'
                : 'Start with a meeting type or build your own link.'}
            </p>
            <button type="button" className="btn primary" onClick={() => create()}>
              <Plus />
              New link
            </button>
          </div>
          {!s.links.length && <LinkStarters create={create} />}
          {s.links.map((l) => {
            const a = mainAccount(s, l.account)
            const status = used(l)
              ? 'Used'
              : !l.active
                ? 'Paused'
                : unavailable(s, l.account)
                  ? 'Check sync'
                  : l.once
                    ? 'One-off'
                    : 'Reusable'
            return (
              <div key={l.id} className="linkitem row">
                <span className="badge" data-tone={a.tone}>
                  <Logo name={a.provider} size={20} />
                </span>
                <div className="space column">
                  <span className="row">
                    <b>{l.name}</b>
                    <small className="statuspill">{status}</small>
                  </span>
                  <small>
                    {l.length} min · {clock(l.from)}–{clock(l.until)} · {a.name}
                  </small>
                  <small>
                    {l.buffer} min buffer · {a.address}
                  </small>
                </div>
                <div className="row">
                  <button
                    type="button"
                    className="link"
                    aria-label={'Availability for ' + l.name}
                    onClick={() => {
                      pickDay(
                        Array.from({ length: 14 }, (_, n) => today + n).find(
                          (day) => bookable(s, l, day, at).length,
                        ) ?? today,
                      )
                      inspect(l)
                    }}
                  >
                    <SearchCheck size={16} />
                    Check times
                  </button>
                  {!used(l) && (
                    <IconButton
                      label={(l.active ? 'Pause ' : 'Resume ') + l.name}
                      onClick={() =>
                        save(l.active ? 'Bookings paused' : 'Bookings resumed', l.name, {
                          links: s.links.map((item) =>
                            item.id === l.id ? { ...item, active: !item.active } : item,
                          ),
                        })
                      }
                    >
                      {l.active ? <Pause /> : <Play />}
                    </IconButton>
                  )}
                  <IconButton label={'Edit ' + l.name} onClick={() => setForm(l)}>
                    <Pencil />
                  </IconButton>
                  <IconButton
                    disabled={!l.active || used(l)}
                    label={'Copy link for ' + l.name}
                    onClick={async () => {
                      const url = s.capabilities.guest + '/book/' + l.id
                      try {
                        await navigator.clipboard.writeText(url)
                        toast(
                          s.capabilities.localOnly ? 'Link copied · this device only' : 'Link copied',
                        )
                      } catch {
                        setCopy(url)
                      }
                    }}
                  >
                    <Copy />
                  </IconButton>
                  <button type="button" className="btn quiet" onClick={() => show(l.id)}>
                    <Eye />
                    Preview
                  </button>
                </div>
              </div>
            )
          })}
          {copy && (
            <label>
              Copy this scheduling link
              <input readOnly onFocus={(e) => e.target.select()} value={copy} />
            </label>
          )}
          <small className="row">
            <LockKeyhole size={15} />
            {s.capabilities.localOnly
              ? 'Links currently work on this device. Configure DAYMARK_PUBLIC_ORIGIN to share externally.'
              : 'Anyone with an active link can book. Only free times are shown.'}
          </small>
        </div>
      )}
    </Modal>
  )
}
