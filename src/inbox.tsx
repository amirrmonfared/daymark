import { useState } from 'react'
import { ArrowRight, Inbox, Search, Settings2 } from 'lucide-react'
import {
  alerts,
  mainAccount,
  messagePlan,
  Provider,
  type Message,
  type Snapshot,
  type Plan,
} from '../shared/calendar/index.ts'
import { Logo, Select } from './ui.tsx'

interface Props {
  s: Snapshot
  stage: (plan: Plan) => void
  archive: (message: Message) => void
  settings: () => void
}
export function InboxPanel({ s, stage, archive, settings }: Props) {
  const [filter, pick] = useState('')
  const [query, search] = useState('')
  const [length, duration] = useState(30)
  const inboxes = s.accounts.filter((a) => a.inbox)
  const items = alerts(s).filter(
    (m) =>
      (!filter || m.via === filter) &&
      [m.sender, m.email, m.subject, m.body]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  return (
    <section className="stack gap12">
      {!!inboxes.length && (
        <>
          <div className="mailsearch row">
            <Search size={16} />
            <input
              aria-label="Search requests"
              placeholder="Search requests"
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="row mailfilters">
            <Select aria-label="Filter inbox" value={filter} onChange={(e) => pick(e.target.value)}>
              <option value="">All inboxes</option>
              {inboxes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.address}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Meeting length"
              value={length}
              onChange={(e) => duration(+e.target.value)}
            >
              {[15, 30, 45, 60, 90].map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} min
                </option>
              ))}
            </Select>
          </div>
          <small>{items.length} open · Starred or flagged mail</small>
        </>
      )}
      {items.map((m) => {
        const a = mainAccount(s, m.via)
        return (
          <article className="mail" key={m.id}>
            <div className="row">
              <Logo name={a.provider === Provider.Google ? 'gmail' : 'outlook'} size={18} />
              <strong>{m.sender}</strong>
            </div>
            <small>To {a.address}</small>
            <h3>{m.subject}</h3>
            <p>{m.body}</p>
            <div className="row">
              <button
                type="button"
                className="btn accentbtn"
                onClick={() => stage(messagePlan(s, { ...m, duration: length }))}
              >
                Review plan <ArrowRight />
              </button>
              <button type="button" className="link" onClick={() => archive(m)}>
                Dismiss
              </button>
            </div>
          </article>
        )
      })}
      {!items.length && (
        <div className="emptyinbox stack gap12">
          <Inbox size={29} />
          <h3>{filter || query ? 'No matches' : 'No open requests'}</h3>
          <p>
            {filter || query
              ? 'Try another inbox or search term.'
              : inboxes.length
                ? 'New starred or flagged mail will appear here.'
                : 'Connect Gmail or Outlook with inbox access to turn starred or flagged mail into a meeting proposal.'}
          </p>
        </div>
      )}
      <button type="button" className="link" onClick={settings}>
        <Settings2 size={15} />
        Manage inboxes
      </button>
    </section>
  )
}
