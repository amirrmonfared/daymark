import { useEffect, useRef, useState, useId, type ReactNode, type ComponentProps } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Check,
  ChevronDown,
  X,
  Headphones,
  LockKeyhole,
  Calendar,
  Clock3,
  Coffee,
  Heart,
  Dumbbell,
  Pin,
  UsersRound,
} from 'lucide-react'
import {
  date,
  dayOffset,
  dayName,
  week,
  mainAccount,
  range,
  type Snapshot,
  type Brand,
  type Entry,
  EventKind,
} from '../shared/calendar/index.ts'

declare const BRAND_ASSETS: Record<Brand, string>
export const brandNames: Record<Brand, string> = {
  local: 'Local calendar',
  calendar: 'Google Calendar',
  gmail: 'Gmail',
  outlook: 'Microsoft Outlook',
  meet: 'Google Meet',
  teams: 'Microsoft Teams',
  zoom: 'Zoom',
  figma: 'Figma',
  notion: 'Notion',
  linear: 'Linear',
  slack: 'Slack',
}
export function Logo({ name, size = 17 }: { name: Brand; size?: number }) {
  if (name === 'local') return <Calendar size={size} aria-label="Local calendar" />
  return (
    <img
      className={'brand ' + name}
      style={{ width: size, height: size }}
      alt={brandNames[name]}
      title={brandNames[name]}
      src={BRAND_ASSETS[name]}
    />
  )
}

export function Mark({ size = 32 }: { size?: number }) {
  const id = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2=".8" y2="1">
          <stop stopColor="#8294FF" />
          <stop offset=".56" stopColor="#5157F6" />
          <stop offset="1" stopColor="#3932C8" />
        </linearGradient>
      </defs>
      <g fill={'url(#' + id + ')'} transform="rotate(-21 18 18)">
        {Array.from({ length: 10 }, (_, i) => i).map((i) => (
          <path
            key={i * 36}
            transform={'rotate(' + i * 36 + ' 18 18)'}
            d="M17 1.6 Q20 .8 22.9 2.45 L21.65 10.1 16.8 13.1Z"
          />
        ))}
      </g>
    </svg>
  )
}
export function AgentIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => i).map((i) => (
        <ellipse
          key={i * 45}
          cx="16"
          cy="16"
          rx="14"
          ry="7.5"
          transform={'rotate(' + 22.5 * i + ' 16 16)'}
          stroke={i < 4 ? '#6865ff' : '#4954e9'}
          strokeWidth="1.6"
        />
      ))}
    </svg>
  )
}
export function Dawn() {
  const id = useId()
  return (
    <svg className="dawn" aria-hidden="true" viewBox="0 0 320 120" preserveAspectRatio="none">
      <defs>
        <linearGradient id={id + 'sun'} x2=".15" y2="1">
          <stop stopColor="#ffae78" />
          <stop offset=".53" stopColor="#ffc597" />
          <stop offset="1" stopColor="#ffe4cb" />
        </linearGradient>
        <radialGradient id={id + 'glow'}>
          <stop stopColor="#ffdecb" stopOpacity=".87" />
          <stop offset="1" stopColor="#ffe7de" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + 'stroke'} x2="1" y2=".1">
          <stop stopColor="#8aa7ff" />
          <stop offset=".35" stopColor="#6055ef" />
          <stop offset=".68" stopColor="#9292ff" />
          <stop offset="1" stopColor="#4363f6" />
        </linearGradient>
        <linearGradient id={id + 'mask'} x2="0" y2="1">
          <stop stopColor="white" offset=".55" />
          <stop stopColor="black" offset="1" />
        </linearGradient>
        <mask id={id + 'fade'}>
          <rect width="320" height="120" fill={'url(#' + id + 'mask)'} />
        </mask>
      </defs>
      <g mask={'url(#' + id + 'fade)'}>
        <ellipse className="skylight" cx="198" cy="58" rx="116" ry="67" fill={'url(#' + id + 'glow)'} />
        <circle className="orb" cx="198" cy="57" r="32" fill={'url(#' + id + 'sun)'} />
        <path d="M-1 75 Q58 36 123 61 T246 53 T340 65 V120 H0" fill="#ecefff" />
        {Array.from({ length: 38 }, (_, i) => i).map((i) => (
          <path
            key={i}
            d={`M-8 ${76 + i * 1.35} C 50 ${42 + i * 2.15},88 ${48 + i * 1.3},140 ${67 + i} S232 ${70 + i * 1.32},278 ${37 + i * 1.3} Q312 ${12 + i * 1.4} 345 ${24 + i * 1.6}`}
            fill="none"
            stroke="#9696ff"
            strokeOpacity=".73"
            strokeWidth=".63"
          />
        ))}
        <path d="M0 48 C50 2 105 53 149 76 Q193 100 252 74 T340 74 V124 H-5" fill="#eaedff" />
        {Array.from({ length: 50 }, (_, i) => i).map((i) => (
          <path
            key={i}
            d={`M-5 ${51 + i * 1.05} C60 ${-6 + i * 2.4} 90 ${48 + i * 1.86} 155 ${78 + i * 0.85} S277 ${43 + i * 1.22} 340 ${65 + i}`}
            fill="none"
            stroke={'url(#' + id + 'stroke)'}
            strokeWidth=".74"
            strokeOpacity=".91"
          />
        ))}
        <path d="M-3 89 C80 115 147 31 228 65 C270 82 293 87 330 51 V120 H0" fill="#eef0ff" />
        {Array.from({ length: 46 }, (_, i) => i).map((i) => (
          <path
            key={i}
            d={`M-3 ${89 + i * 0.88} C80 ${115 + i * 0.8} ${147 - i * 0.6} ${31 + i * 1.6} 228 ${65 + i * 1.26} C270 ${82 + i * 1.22} 293 ${87 + i} 330 ${51 + i * 1.1}`}
            fill="none"
            stroke={'url(#' + id + 'stroke)'}
            strokeOpacity=".9"
            strokeWidth=".84"
          />
        ))}
      </g>
    </svg>
  )
}
export function IconButton({ label, ...props }: { label: string } & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={'ic ' + (props.className || '')}
    />
  )
}
export function Modal({
  title,
  close,
  children,
  wide = false,
  icon,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
  icon?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <div className="modalhead">
          {icon && <span className="dialogicon">{icon}</span>}
          <h2 className="space" id={titleId}>
            {title}
          </h2>
          <IconButton label="Close" onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Mini({
  today,
  day,
  choose,
  view,
}: {
  today: number
  day: number
  choose: (day: number) => void
  view: string
}) {
  const [offset, setOffset] = useState(0)
  useEffect(() => setOffset(0), [day])
  const t = date(day)
  const first = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + offset, 1))
  const start = dayOffset(first)
  const base = start - ((first.getUTCDay() + 6) % 7)
  const daysInMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const marked = view === 'Day' ? [day] : week(day, view === 'Week' ? 5 : 7)
  return (
    <section className="mini">
      <div className="row">
        <strong>{dayName(start, { month: 'long', year: 'numeric' })}</strong>
        <span className="space" />
        <IconButton label="Previous month" onClick={() => setOffset(offset - 1)}>
          <ChevronLeft />
        </IconButton>
        <IconButton label="Next month" onClick={() => setOffset(offset + 1)}>
          <ChevronRight />
        </IconButton>
      </div>
      <div className="monthgrid">
        {'MTWTFSS'.split('').map((h, i) => (
          <span key={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}>{h}</span>
        ))}
        {Array.from({ length: Math.ceil((start - base + daysInMonth) / 7) * 7 }, (_, i) => {
          const d = base + i
          return (
            <button
              type="button"
              key={d}
              title={dayName(d)}
              aria-label={'Show ' + dayName(d)}
              aria-current={d === today ? 'date' : undefined}
              className={[
                d < start || d >= start + daysInMonth ? 'off' : '',
                marked.includes(d) ? 'selected' : '',
                marked.at(0) === d ? 'first' : '',
                marked.at(-1) === d ? 'last' : '',
                today === d ? 'today' : '',
                day === d && day !== today ? 'chosen' : '',
              ].join(' ')}
              onClick={() => {
                setOffset(0)
                choose(d)
              }}
            >
              <span>{date(d).getUTCDate()}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function Toggle({ label, on, act }: { label: string; on: boolean; act: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={on}
      className="switch"
      onClick={act}
    >
      <span />
    </button>
  )
}
export function EventIcon({ e, size = 15 }: { e: Entry; size?: number }) {
  if (e.icon) return <Logo name={e.icon} size={size} />
  const I =
    e.kind === EventKind.Focus
      ? Headphones
      : e.pinned
        ? LockKeyhole
        : e.kind === EventKind.Personal
          ? /pilates|gym/i.test(e.title)
            ? Dumbbell
            : /family/i.test(e.title)
              ? Heart
              : Coffee
          : Calendar
  return <I size={size} />
}
export function Attendees({ people }: { people: string[] }) {
  return (
    <div className="people" title={people.join(', ')}>
      {people.slice(0, 3).map((name, i) => (
        <span
          key={name + '-' + people.slice(0, i).filter((p) => p === name).length}
          className={'person tint' + ((name.charCodeAt(0) + name.length) % 7)}
        >
          {name.includes('@')
            ? name[0].toUpperCase()
            : name
                .split(' ')
                .map((w) => w[0])
                .join('')
                .slice(0, 2)}
        </span>
      ))}
      {people.length > 3 && <span className="person extra">+{people.length - 3}</span>}
    </div>
  )
}
export function EntryRow({ e, s, open }: { e: Entry; s: Snapshot; open: () => void }) {
  return (
    <button type="button" className="entryrow" onClick={open}>
      <span
        className="badge"
        data-tone={e.kind === EventKind.Focus ? 'violet' : mainAccount(s, e.account).tone}
      >
        <EventIcon e={e} size={18} />
      </span>
      <span className="column space">
        <b>{e.title}</b>
        <small>
          {range(e)} · {mainAccount(s, e.account).name}
        </small>
      </span>
      {e.pinned && <Pin size={15} />}
      <ArrowRight size={15} />
    </button>
  )
}
export function Select({ children, ...props }: ComponentProps<'select'>) {
  return (
    <span className="select">
      <select {...props}>{children}</select>
      <ChevronDown size={14} />
    </span>
  )
}
export function Tick({ on }: { on: boolean }) {
  return <span className={'tick ' + (on ? 'on' : '')}>{on && <Check size={12} strokeWidth={3} />}</span>
}
export function Detail({ event: e, s }: { event: Entry; s: Snapshot }) {
  return (
    <div className="stack gap12 eventdetail">
      <div
        className="row moment"
        data-tone={e.kind === EventKind.Focus ? 'violet' : mainAccount(s, e.account).tone}
      >
        <Clock3 />
        {dayName(e.day)} · {range(e)}
      </div>
      <div className="row">
        <Logo name={mainAccount(s, e.account).provider} />
        {mainAccount(s, e.account).name} · {mainAccount(s, e.account).address}
      </div>
      {e.guests.length > 0 && (
        <div className="row">
          <UsersRound />
          <span>{e.guests.join(', ')}</span>
        </div>
      )}
      {e.place && (
        <div className="row">
          <EventIcon e={e} />
          {/^https?:\/\//i.test(e.place) ? (
            <a href={e.place} target="_blank" rel="noreferrer">
              Open meeting link
            </a>
          ) : (
            e.place
          )}
        </div>
      )}
      {e.note && <p>{e.note}</p>}
    </div>
  )
}
