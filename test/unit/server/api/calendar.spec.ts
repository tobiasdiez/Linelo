import { describe, expect, it, vi } from 'vite-plus/test'
import type { CalendarContext } from '#server/calendar/types'
import ProviderError from '#server/accounts/provider-error'
import addSource from '#server/api/calendars/sources.post'
import apiServer from '../api-server'
import calendarFakes from '../../calendar-fakes'
import calendars from '#server/api/calendars/index.get'
import decide from '#server/api/calendar/decisions.post'
import httpStatus from '#shared/utils/http-status'
import isRecord from '#shared/utils/is-record'
import removeSource from '#server/api/calendars/sources/[id].delete'
import sync from '#server/api/calendar/sync.post'
import undo from '#server/api/calendar/decisions/[id].delete'
import week from '#server/api/calendar/week.get'

const { errorOf } = apiServer
const { event } = calendarFakes
const NOW = new Date('2026-11-17T12:00:00Z')
const WEEK = '?from=2026-11-15T23:00:00Z&to=2026-11-22T23:00:00Z'
const UNKNOWN_ID = '6f1c0000-0000-4000-8000-000000000009'

const routes = {
  'get /api/calendar/week': week,
  'post /api/calendar/sync': sync,
  'post /api/calendar/decisions': decide,
  'delete /api/calendar/decisions/:id': undo,
  'get /api/calendars': calendars,
  'post /api/calendars/sources': addSource,
  'delete /api/calendars/sources/:id': removeSource,
}

/** Mara with Robotics Club as a source, signed in, and the calendar routes served for her. */
async function setupApi() {
  vi.spyOn(console, 'error').mockReturnValue()
  const setup = await calendarFakes.setup()
  const sourceId = await setup.addSource('calendar-robotics', { name: 'Robotics Club' })
  setup.fake.calendar('calendar-robotics').events.push(event({ id: 'build-night' }))
  const calendarOf = vi.fn<(userId: string) => Promise<CalendarContext>>(async () =>
    setup.dependencies(NOW),
  )
  const user = { ...apiServer.mara, id: setup.userId }
  const send = apiServer.serve(routes, apiServer.services({ userOf: async () => user, calendarOf }))
  return { ...setup, sourceId, send, calendarOf }
}

/** The id in the body of an answer. */
function idOf({ body }: { body: unknown }): string {
  return isRecord(body) && typeof body.id === 'string' ? body.id : ''
}

describe('calendar api', () => {
  it('answers 401 when signed out, before reading anything', async () => {
    expect.hasAssertions()
    const calendarOf = vi.fn<(userId: string) => Promise<CalendarContext>>()
    const send = apiServer.serve(
      routes,
      apiServer.services({ userOf: async () => undefined, calendarOf }),
    )

    const answers = await Promise.all(
      Object.keys(routes).map(async route => {
        const [method = '', path = ''] = route.split(' ')
        // Broken JSON would be a 400, but only for someone signed in
        const sent = method === 'post' ? ({ method: 'POST', raw: '{"sourceId":' } as const) : {}
        const answer = await send(path.replace(':id', UNKNOWN_ID), {
          method: method === 'delete' ? 'DELETE' : 'GET',
          ...sent,
        })
        return [route, errorOf(answer)]
      }),
    )

    const signedOut = { status: 401, statusMessage: 'Not signed in' }
    expect(answers).toStrictEqual(Object.keys(routes).map(route => [route, signedOut]))
    expect(calendarOf).not.toHaveBeenCalled()
  })

  it('answers 400 for a body that is not JSON', async () => {
    expect.hasAssertions()
    const { send } = await setupApi()

    const answer = await send('/api/calendar/decisions', { method: 'POST', raw: 'sourceId=x' })

    expect(errorOf(answer)).toStrictEqual({
      status: 400,
      statusMessage: 'Invalid request',
      data: { field: 'request' },
    })
  })

  it('answers 400 with what is wrong with the input', async () => {
    expect.hasAssertions()
    const { send } = await setupApi()

    const answers = await Promise.all([
      send('/api/calendar/week?from=2026-11-15T23:00:00Z&to=2026-12-31T00:00:00Z'),
      send('/api/calendar/decisions', {
        method: 'POST',
        body: { sourceId: 'x', eventId: 'e', decision: 'accept' },
      }),
      send('/api/calendars/sources', {
        method: 'POST',
        body: { kind: 'ics', externalId: 'https://x/feed.ics' },
      }),
    ])

    expect(answers.map(answer => errorOf(answer))).toStrictEqual([
      {
        status: 400,
        statusMessage: 'from and to must be ISO instants, from before to, at most 8 days apart',
        data: { field: 'query' },
      },
      {
        status: 400,
        statusMessage: 'sourceId must be the id of one of your calendar sources',
        data: { field: 'request' },
      },
      { status: 400, statusMessage: 'Unknown calendar kind', data: { field: 'request' } },
    ])
  })

  it('answers 200 with the week, the sync report and the calendars', async () => {
    expect.hasAssertions()
    const { send } = await setupApi()

    const [weekAnswer, syncAnswer, calendarsAnswer] = await Promise.all([
      send(`/api/calendar/week${WEEK}`),
      send('/api/calendar/sync', { method: 'POST' }),
      send('/api/calendars'),
    ])

    expect(calendarsAnswer.status).toBe(httpStatus.ok)
    expect(weekAnswer).toMatchObject({
      status: 200,
      body: { suggestions: [{ eventId: 'build-night' }] },
    })
    expect(syncAnswer).toStrictEqual({
      status: 200,
      body: { updated: 0, removed: [], unreachable: [] },
    })
  })

  it('answers 201 for a decision, 409 for a second one, and 204 for its undo', async () => {
    expect.hasAssertions()
    const { send, sourceId } = await setupApi()
    const sent = {
      method: 'POST',
      body: { sourceId, eventId: 'build-night', decision: 'accept' },
    } as const

    const created = await send('/api/calendar/decisions', sent)
    const again = await send('/api/calendar/decisions', sent)
    const undone = await send(`/api/calendar/decisions/${idOf(created)}`, { method: 'DELETE' })

    expect([created.status, errorOf(again), undone]).toStrictEqual([
      httpStatus.created,
      { status: 409, statusMessage: 'Decided already' },
      { status: 204, body: undefined },
    ])
  })

  it('answers 404 for what is not the user’s or does not exist', async () => {
    expect.hasAssertions()
    const { send, sourceId } = await setupApi()
    function post(path: string, body: unknown) {
      return send(path, { method: 'POST', body })
    }

    const answers = await Promise.all([
      send('/api/calendar/decisions/not-a-uuid', { method: 'DELETE' }),
      send(`/api/calendar/decisions/${UNKNOWN_ID}`, { method: 'DELETE' }),
      send('/api/calendars/sources/robotics', { method: 'DELETE' }),
      post('/api/calendar/decisions', { sourceId: UNKNOWN_ID, eventId: 'e', decision: 'dismiss' }),
      post('/api/calendar/decisions', { sourceId, eventId: 'unknown', decision: 'dismiss' }),
      post('/api/calendars/sources', { kind: 'outlook', externalId: 'calendar-unknown' }),
    ])

    expect(answers.map(answer => errorOf(answer))).toStrictEqual([
      { status: 404, statusMessage: 'No such decision' },
      { status: 404, statusMessage: 'No such decision' },
      { status: 404, statusMessage: 'No such calendar source' },
      { status: 404, statusMessage: 'No such calendar source' },
      { status: 404, statusMessage: 'No such event' },
      { status: 404, statusMessage: 'No such calendar' },
    ])
  })

  it('answers 201 for a new source and 204 for its removal', async () => {
    expect.hasAssertions()
    const { send, fake } = await setupApi()
    fake.addCalendar('calendar-choir')

    const added = await send('/api/calendars/sources', {
      method: 'POST',
      body: { kind: 'outlook', externalId: 'calendar-choir' },
    })
    const id = idOf(added)
    const removed = await send(`/api/calendars/sources/${id}`, { method: 'DELETE' })

    expect(added).toStrictEqual({ status: 201, body: { id, name: 'calendar-choir' } })
    expect(removed).toStrictEqual({ status: 204, body: undefined })
  })

  it('answers 403 consent without calendar access, 401 reconnect, and 503 when Graph is down', async () => {
    expect.hasAssertions()
    const { send, fake, calendarOf } = await setupApi()

    calendarOf.mockRejectedValueOnce(new ProviderError('consent', 'No account has a calendar'))
    const consent = await send(`/api/calendar/week${WEEK}`)
    fake.provider.listMainEvents.mockRejectedValueOnce(new ProviderError('reconnect', 'Refused'))
    const reconnect = await send(`/api/calendar/week${WEEK}`)
    fake.provider.listCalendars.mockRejectedValueOnce(new ProviderError('unavailable', 'Down'))
    const unavailable = await send('/api/calendars')

    expect([consent, reconnect, unavailable].map(answer => errorOf(answer))).toStrictEqual([
      { status: 403, statusMessage: 'Permission missing', data: { reason: 'consent' } },
      { status: 401, statusMessage: 'Sign in again', data: { reason: 'reconnect' } },
      { status: 503, statusMessage: 'Provider unavailable' },
    ])
  })

  it('lets other failures through as server errors', async () => {
    expect.hasAssertions()
    const { send, calendarOf } = await setupApi()

    calendarOf.mockRejectedValueOnce(new Error('Bug'))

    const { status } = await send(`/api/calendar/week${WEEK}`)

    expect(status).toBe(httpStatus.internalServerError)
  })
})
