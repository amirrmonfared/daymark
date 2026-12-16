import { useState } from 'react'
import { ArrowRight, LockKeyhole } from 'lucide-react'
import { api, messageOf } from './api.ts'
import { Mark, Dawn } from './ui.tsx'

export function PairBrowser() {
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  return (
    <main className="guest pairing">
      <section className="pair-card">
        <div className="row">
          <Mark size={30} />
          <b>Daymark</b>
        </div>
        <Dawn />
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            const code = String(new FormData(e.currentTarget).get('code') || '')
            setWaiting(true)
            try {
              await api.pair(code)
              location.reload()
            } catch (error) {
              setError(messageOf(error))
              setWaiting(false)
            }
          }}
        >
          <h1>Pair this browser</h1>
          <p>
            Run <code>npm run pair</code> in your Daymark folder on this computer. The code works once
            and expires in five minutes.
          </p>
          <label>
            Pairing code
            <input
              name="code"
              type="password"
              autoComplete="one-time-code"
              spellCheck={false}
              required
              maxLength={64}
              placeholder="Enter your one-time code"
            />
          </label>
          {error && (
            <div className="warning" role="alert">
              {error}
            </div>
          )}
          <button type="submit" className="btn action" disabled={waiting}>
            Open calendar <ArrowRight />
          </button>
          <small className="row">
            <LockKeyhole size={15} />
            Remember this browser for 30 days
          </small>
        </form>
      </section>
    </main>
  )
}
