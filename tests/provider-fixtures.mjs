import { localTime, iso } from '../shared/calendar/index.ts'

export function responses() {
  const calls = []
  const config = { fail: false, email: 'host@example.org' }
  const start = iso(localTime('UTC').today + 2) + 'T09:00:00'
  const end = iso(localTime('UTC').today + 2) + 'T10:00:00'
  const remote = []
  const transport = async (url, options) => {
    const u = new URL(url)
    const { method } = options
    if (u.pathname.endsWith('/token'))
      return Response.json({ refresh_token: 'fixture-refresh', access_token: 'fixture-access' })
    if (u.pathname.endsWith('/userinfo') || u.pathname.endsWith('/me'))
      return Response.json({ email: config.email, mail: config.email })
    if (method !== 'GET') {
      const body = options.body ? JSON.parse(options.body) : null
      calls.push({ url, method, body })
      if (method === 'DELETE') return new Response(null, { status: 204 })
      const id = body.id || 'remote-' + calls.length
      if (method === 'POST') remote.push({ ...body, id })
      return Response.json({ id: method === 'PATCH' ? u.pathname.split('/').at(-1) : id })
    }
    if (config.malformed && u.pathname.endsWith('/calendarView'))
      return Response.json({ value: [{ id: 'slot' }] })
    if (config.malformed && u.searchParams.has('pageToken'))
      return Response.json({ items: [{ id: 'session' }] })
    if (u.pathname.endsWith('/calendarView')) {
      if (config.fail) return new Response(null, { status: 503 })
      return Response.json({
        value: [
          {
            id: 'slot',
            subject: 'Private legal meeting',
            start: { dateTime: start },
            end: { dateTime: end },
          },
          { id: 'free', showAs: 'free' },
          ...remote.filter((r) => r.subject),
        ],
      })
    }
    if (u.pathname.endsWith('/events')) {
      if (!u.searchParams.get('pageToken'))
        return Response.json({
          items: [{ id: 'gone', status: 'cancelled' }],
          nextPageToken: 'next-page',
        })
      return Response.json({
        items: [
          {
            id: 'session',
            summary: 'Customer interview',
            start: { dateTime: start + 'Z' },
            end: { dateTime: end + 'Z' },
          },
          ...remote.filter((r) => r.summary),
        ],
      })
    }
    if (u.hostname.includes('gmail')) {
      if (u.pathname.endsWith('/messages')) return Response.json({ messages: [{ id: 'sample1' }] })
      return Response.json({
        payload: {
          headers: [
            { name: 'From', value: 'Lee <lee@example.org>' },
            { name: 'Subject', value: 'Lunch next Tuesday?' },
          ],
        },
        snippet: 'Can we catch up?',
      })
    }
    if (u.pathname.endsWith('/inbox/messages'))
      return Response.json({
        value: [
          {
            id: 'flag1',
            from: { emailAddress: { name: 'Pat', address: 'pat@example.org' } },
            subject: 'Review',
            bodyPreview: 'Do you have 30 minutes?',
          },
        ],
      })
    throw new Error('Unexpected request')
  }
  return { calls, config, transport }
}
