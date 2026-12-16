import { z } from 'zod'
import { Limits, Provider } from '../../shared/calendar/schema.ts'
import { check, Problem } from '../problem.ts'
import { instant } from '../time.ts'
import { dayOffset } from '../../shared/calendar/dates.ts'
import {
  authorizedRequest,
  checkPage,
  digest,
  normalizeMail,
  remoteId,
  type Platform,
  type RemoteEvent,
  type Publication,
} from './provider.ts'

const google = 'https://www.googleapis.com'
const gmail = 'https://gmail.googleapis.com'
const calendar = google + '/calendar/v3/calendars/primary/events'
const mailbox = gmail + '/gmail/v1/users/me/messages'
const permission = google + '/auth/'
const time = z.object({
  dateTime: z.iso.datetime({ offset: true }).optional(),
  date: z.iso.date().optional(),
})
const remote = remoteId.extend({
  summary: z.string().nullish(),
  status: z.string().optional(),
  transparency: z.string().optional(),
  attendees: z
    .array(z.object({ self: z.boolean().optional(), responseStatus: z.string().optional() }))
    .optional(),
  start: time.optional(),
  end: time.optional(),
  extendedProperties: z.object({ private: z.record(z.string(), z.string()).optional() }).optional(),
})
const page = z.object({
  items: z.array(remote),
  nextPageToken: z.string().optional(),
  timeZone: z.string().optional(),
})
const message = z.object({
  snippet: z.string().optional(),
  payload: z.object({ headers: z.array(z.object({ name: z.string(), value: z.string() })) }),
})
const messages = z.object({ messages: z.array(remoteId).default([]) })
function timestamp(value: z.infer<typeof time> | undefined, zone: string) {
  if (value?.dateTime) return value.dateTime
  check(value?.date, 'Missing Google event time.', 502)
  return instant(zone, dayOffset(new Date(value.date)), 0)
}
function calendarEvent(item: z.infer<typeof remote>, zone: string): RemoteEvent | undefined {
  if (
    item.status === 'cancelled' ||
    item.transparency === 'transparent' ||
    item.attendees?.some((p) => p.self && p.responseStatus === 'declined')
  )
    return
  return {
    id: item.id,
    title: item.summary || 'Busy',
    owner: item.extendedProperties?.private?.daymark,
    start: timestamp(item.start, zone),
    end: timestamp(item.end, zone),
  }
}
function payload(event: Publication) {
  return {
    ...(event.type === 'create' ? { id: digest(event.operation) } : {}),
    summary: event.title,
    visibility: 'private',
    transparency: 'opaque',
    start: { dateTime: event.start },
    end: { dateTime: event.end },
    extendedProperties: { private: { daymark: event.account } },
    reminders: { useDefault: false },
  }
}

export const googleCalendar: Platform = {
  id: Provider.Google,
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  params: { access_type: 'offline', prompt: 'select_account consent' },
  permissions: ({ mail, write }) => [
    permission + 'userinfo.email',
    permission + 'calendar.events' + (write ? '' : '.readonly'),
    ...(mail ? [permission + 'gmail.readonly'] : []),
  ],
  open(transport, token) {
    const request = authorizedRequest({ transport, token, origins: [google, gmail] })
    return {
      async identity() {
        const profile = z
          .object({ email: z.email() })
          .parse(await request(google + '/oauth2/v2/userinfo'))
        return profile.email
      },
      async events({ from, until, zone }) {
        const query = new URLSearchParams({
          timeMin: from,
          timeMax: until,
          singleEvents: 'true',
          maxResults: '2500',
        })
        const events: RemoteEvent[] = []
        for (let i = 0; ; i++) {
          checkPage(i, events.length)
          const result = page.parse(await request(calendar + '?' + query))
          for (const raw of result.items) {
            const event = calendarEvent(raw, result.timeZone || zone)
            if (event) events.push(event)
          }
          if (!result.nextPageToken) return events
          query.set('pageToken', result.nextPageToken)
        }
      },
      async inbox() {
        const list = messages.parse(
          await request(
            mailbox + '?labelIds=STARRED&labelIds=INBOX&maxResults=' + Limits.mailPerAccount,
          ),
        )
        const result = []
        for (const { id } of list.messages.slice(0, Limits.mailPerAccount)) {
          const data = message.parse(
            await request(
              mailbox +
                '/' +
                encodeURIComponent(id) +
                '?format=metadata&metadataHeaders=From&metadataHeaders=Subject',
            ),
          )
          const header = (name: string) =>
            data.payload.headers.find((h) => h.name.toLowerCase() === name)?.value || ''
          const from = header('from')
          const email = z.email().safeParse((from.match(/<(.+?)>/)?.[1] || from).trim())
          if (!email.success) continue
          result.push(
            normalizeMail({
              id,
              subject: header('subject'),
              sender: from.split('<')[0].replaceAll('"', ''),
              email: email.data,
              body: data.snippet || '',
            }),
          )
        }
        return result
      },
      async publish(event) {
        const path =
          calendar +
          (event.type === 'update' ? '/' + encodeURIComponent(event.remote) : '') +
          '?sendUpdates=none'
        try {
          return remoteId.parse(
            await request(path, event.type === 'update' ? 'PATCH' : 'POST', payload(event)),
          ).id
        } catch (error) {
          if (event.type === 'update' || !(error instanceof Problem) || error.status !== 409) throw error
          const found = remote.parse(await request(calendar + '/' + digest(event.operation)))
          check(
            found.extendedProperties?.private?.daymark === event.account,
            'Cannot verify existing copy.',
            502,
          )
          return found.id
        }
      },
      async remove(id) {
        await request(calendar + '/' + encodeURIComponent(id) + '?sendUpdates=none', 'DELETE')
      },
    }
  },
}
