import { z } from 'zod'
import { Limits, Provider } from '../../shared/calendar/schema.ts'
import { check } from '../problem.ts'
import {
  authorizedRequest,
  checkPage,
  normalizeMail,
  remoteId,
  type Platform,
  type RemoteEvent,
  type Publication,
} from './provider.ts'

const microsoft = 'https://login.microsoftonline.com/common/oauth2/v2.0/'
const graph = 'https://graph.microsoft.com'
const me = graph + '/v1.0/me'
const calendar = me + '/events'
const time = z.object({ dateTime: z.string(), timeZone: z.string().optional() })
const event = remoteId.extend({
  subject: z.string().nullish(),
  isCancelled: z.boolean().optional(),
  showAs: z.string().optional(),
  responseStatus: z.object({ response: z.string() }).optional(),
  start: time.optional(),
  end: time.optional(),
})
const page = z.object({ value: event.array(), '@odata.nextLink': z.url().optional() })
const sender = z.object({ name: z.string().nullish(), address: z.string() })
const messages = z.object({
  value: remoteId
    .extend({
      subject: z.string().nullish(),
      bodyPreview: z.string().nullish(),
      from: z.object({ emailAddress: sender }).nullish(),
    })
    .array(),
})
function timestamp(value: z.infer<typeof time> | undefined) {
  check(value?.dateTime, 'Missing Microsoft event time.', 502)
  if (/(Z|[+-]\d\d:\d\d)$/.test(value.dateTime)) return value.dateTime
  check(!value.timeZone || value.timeZone === 'UTC', 'Unexpected Microsoft event zone.', 502)
  return value.dateTime + 'Z'
}
function payload(event: Publication) {
  const utc = (date: string) => ({ dateTime: date.replace(/Z$/, ''), timeZone: 'UTC' })
  return {
    ...(event.type === 'create' ? { transactionId: event.operation } : {}),
    subject: event.title,
    sensitivity: 'private',
    showAs: 'busy',
    isReminderOn: false,
    start: utc(event.start),
    end: utc(event.end),
  }
}
export const microsoftOutlook: Platform = {
  id: Provider.Microsoft,
  authorize: microsoft + 'authorize',
  token: microsoft + 'token',
  params: { prompt: 'select_account' },
  permissions: ({ mail, write }) => [
    'offline_access',
    'User.Read',
    write ? 'Calendars.ReadWrite' : 'Calendars.Read',
    ...(mail ? ['Mail.Read'] : []),
  ],
  open(transport, token) {
    const request = authorizedRequest({
      transport,
      token,
      origins: [graph],
      headers: { Prefer: 'outlook.timezone="UTC"' },
    })
    return {
      async identity() {
        const profile = z
          .object({ mail: z.string().nullish(), userPrincipalName: z.string().optional() })
          .parse(await request(me + '?$select=mail,userPrincipalName'))
        return z.email().parse(profile.mail || profile.userPrincipalName)
      },
      async events({ from, until }) {
        const events: RemoteEvent[] = []
        const query = new URLSearchParams({
          startDateTime: from,
          endDateTime: until,
          $top: '500',
          $select: 'id,subject,start,end,isCancelled,showAs,responseStatus',
        })
        let url = me + '/calendar/calendarView?' + query
        for (let i = 0; url; i++) {
          checkPage(i, events.length)
          const result = page.parse(await request(url))
          for (const item of result.value) {
            if (
              item.isCancelled ||
              item.showAs === 'free' ||
              item.responseStatus?.response === 'declined'
            )
              continue
            events.push({
              id: item.id,
              title: item.subject || 'Busy',
              start: timestamp(item.start),
              end: timestamp(item.end),
            })
          }
          url = result['@odata.nextLink'] || ''
        }
        return events
      },
      async inbox() {
        const query = new URLSearchParams({
          $filter: "flag/flagStatus eq 'flagged'",
          $top: String(Limits.mailPerAccount),
          $select: 'id,from,subject,bodyPreview',
        })
        const list = messages.parse(await request(me + '/mailFolders/inbox/messages?' + query))
        const result = []
        for (const item of list.value.slice(0, Limits.mailPerAccount)) {
          const from = item.from?.emailAddress
          const email = z.email().safeParse(from?.address)
          if (!email.success) continue
          result.push(
            normalizeMail({
              id: item.id,
              subject: item.subject || '',
              sender: from?.name || '',
              email: email.data,
              body: item.bodyPreview || '',
            }),
          )
        }
        return result
      },
      async publish(event) {
        const update = event.type === 'update'
        const path = calendar + (update ? '/' + encodeURIComponent(event.remote) : '')
        return remoteId.parse(await request(path, update ? 'PATCH' : 'POST', payload(event))).id
      },
      async remove(id) {
        await request(calendar + '/' + encodeURIComponent(id), 'DELETE')
      },
    }
  },
}
