import type { CalendarEvent, TimeRange } from '#shared/api/calendar'
import type {
  CalendarProvider,
  EventContent,
  ProviderCalendar,
  Series,
  SourceReader,
} from '../types'
import type {
  GraphCollection,
  GraphSession,
  SdkApi,
  SdkCalendar,
  SdkEvent,
  SdkEventCollectionResponse,
  SdkPatternedRecurrence,
  SdkRequest,
} from '../../microsoft/types'
import {
  createCalendarCollectionResponseFromDiscriminatorValue,
  createEventCollectionResponseFromDiscriminatorValue,
  createEventFromDiscriminatorValue,
  createPatternedRecurrenceFromDiscriminatorValue,
} from '@microsoft/msgraph-sdk/models/index.js'
import type { Connection } from '../../accounts/types'
import type { Gone } from '#shared/utils/is-gone'
import ProviderError from '../../accounts/provider-error'
import calendarTime from '#shared/utils/calendar-time'
import graphClient from '../../microsoft/graph-client'
import httpStatus from '#shared/utils/http-status'
import isGone from '#shared/utils/is-gone'
import microsoftEvents from './microsoft-events'

/*
 * Microsoft Graph adapter for calendars, through the Graph SDK. Listings are read in UTC;
 * series copies in their recurrence zone. Events by id are read in JSON batches.
 */

/** Event ids that survive moves between calendars. */
const IMMUTABLE_IDS = 'IdType="ImmutableId"'
const BY_IMMUTABLE_ID = graphClient.prefer(IMMUTABLE_IDS)
const PAGE_SIZE = 100
const EVENT_FIELDS: readonly (keyof SdkEvent)[] = [
  'id',
  'seriesMasterId',
  'iCalUId',
  'subject',
  'start',
  'end',
  'isAllDay',
  'location',
  'isCancelled',
  'sensitivity',
  'type',
  'changeKey',
  'webLink',
  'originalStartTimeZone',
]
const DETAIL_FIELDS: readonly (keyof SdkEvent)[] = [...EVENT_FIELDS, 'body']
const SERIES_FIELDS: readonly (keyof SdkEvent)[] = [
  'id',
  'changeKey',
  'isCancelled',
  'subject',
  'body',
  'location',
  'isAllDay',
  'start',
  'end',
  'recurrence',
  'cancelledOccurrences',
  'originalStartTimeZone',
]
const CALENDAR_FIELDS: readonly (keyof SdkCalendar)[] = ['id', 'name', 'isDefaultCalendar']

interface Dependencies {
  /** The clock, for the next occurrence of a series. */
  now?: () => Date
}

/** A calendar of the account, as the SDK addresses it: the main one or one by id. */
type CalendarOf = (api: SdkApi) => ReturnType<SdkApi['me']['calendars']['byCalendarId']>

const EVENTS: GraphCollection<SdkEvent, CalendarEvent> = {
  page: createEventCollectionResponseFromDiscriminatorValue,
  headers: BY_IMMUTABLE_ID,
  parse: microsoftEvents.parseEvent,
}

const CALENDARS: GraphCollection<SdkCalendar, ProviderCalendar> = {
  page: createCalendarCollectionResponseFromDiscriminatorValue,
  headers: BY_IMMUTABLE_ID,
  parse: ({ id, name, isDefaultCalendar }) =>
    id
      ? { externalId: id, name: name?.trim() || 'Calendar', isDefault: isDefaultCalendar === true }
      : undefined,
}

/** The error for a failed call: a 403 means the account did not grant calendar access (or lost it). */
function failure(status: number | undefined, what: string): Error {
  return status === httpStatus.forbidden
    ? new ProviderError('consent', `Microsoft Graph refused to ${what} (403)`)
    : new ProviderError(
        'unavailable',
        `Microsoft Graph could not ${what} (${status ?? 'no answer'})`,
      )
}

function inZone(zone: string): Record<string, string[]> {
  return graphClient.prefer(IMMUTABLE_IDS, `outlook.timezone="${zone}"`)
}

/**
 * The body Graph gets for a copy: a personal appointment, no attendees, busy, Outlook's
 * default reminder. Its recurrence is kept as Graph's JSON, read into the SDK's model.
 */
function graphContent({ location, recurrence, ...rest }: Partial<EventContent>): SdkEvent {
  return {
    ...rest,
    ...(location === undefined ? {} : { location: { displayName: location } }),
    ...(recurrence === undefined
      ? {}
      : {
          recurrence: graphClient.fromJson<SdkPatternedRecurrence>(
            recurrence,
            createPatternedRecurrenceFromDiscriminatorValue,
          ),
        }),
  }
}

/** Calls Graph for the account; a failure is reported as `what` failing. */
function run<Result>(
  connection: Connection,
  what: string,
  call: (session: GraphSession) => Promise<Result>,
): Promise<Result> {
  return graphClient.withSession(connection, call, {
    failure: refusal => failure(refusal.status, what),
  })
}

/** The events of a calendar in the range, every page of them. */
function readView(
  connection: Connection,
  calendarOf: CalendarOf | undefined,
  range: TimeRange,
): Promise<CalendarEvent[]> {
  return run(connection, 'read a calendar', async session => {
    const calendar = calendarOf ? calendarOf(session.api) : session.api.me.calendar
    const page = await calendar.calendarView.get({
      queryParameters: {
        startDateTime: range.from,
        endDateTime: range.to,
        select: [...EVENT_FIELDS],
        orderby: ['start/dateTime'],
        top: PAGE_SIZE,
      },
      headers: BY_IMMUTABLE_ID,
    })
    const limit = Number.POSITIVE_INFINITY
    const { entries } = await session.collect(page, { limit, collection: EVENTS })
    return entries
  })
}

/** Reads events by id, in one batch; a 404 is `gone`. */
function eventsById<Parsed>(
  connection: Connection,
  ids: readonly string[],
  {
    request,
    parse,
  }: {
    request: (api: SdkApi, id: string) => SdkRequest
    parse: (event: SdkEvent) => Parsed | undefined
  },
): Promise<(Parsed | Gone)[]> {
  if (ids.length === 0) {
    return Promise.resolve([])
  }
  return run(connection, 'read an event', async session => {
    const answers = await session.batch(ids.map(id => request(session.api, id)))
    return ids.flatMap((id, index): (Parsed | Gone)[] => {
      const answer = answers[index]
      if (answer?.status === httpStatus.notFound) {
        return [{ id, gone: true }]
      }
      const event = answer?.read<SdkEvent>(createEventFromDiscriminatorValue)
      const parsed = event ? parse(event) : undefined
      return parsed === undefined ? [] : [parsed]
    })
  })
}

async function seriesMasters(
  connection: Connection,
  calendarOf: CalendarOf,
  ids: readonly string[],
): Promise<SdkEvent[]> {
  const masters = await eventsById(connection, ids, {
    request: (api, id) =>
      calendarOf(api)
        .events.byEventId(id)
        .toGetRequestInformation({
          queryParameters: { select: [...SERIES_FIELDS] },
          headers: BY_IMMUTABLE_ID,
        }),
    parse: master => (master.id ? master : undefined),
  })
  return masters.filter(entry => !isGone(entry))
}

function listCalendars(connection: Connection): Promise<ProviderCalendar[]> {
  return run(connection, 'list the calendars', async session => {
    const page = await session.api.me.calendars.get({
      queryParameters: { select: [...CALENDAR_FIELDS] },
      headers: BY_IMMUTABLE_ID,
    })
    const limit = Number.POSITIVE_INFINITY
    const { entries } = await session.collect(page, { limit, collection: CALENDARS })
    return entries
  })
}

async function createEvent(
  connection: Connection,
  content: EventContent,
  transactionId: string,
): Promise<{ id: string; version: string | null; event?: CalendarEvent }> {
  const created = await run(connection, 'create an event', session =>
    session.api.me.calendar.events.post(
      // A copy is a personal appointment: no attendees, so nobody gets an invitation
      { ...graphContent(content), transactionId, showAs: 'busy' },
      { headers: BY_IMMUTABLE_ID },
    ),
  )
  if (!created?.id) {
    throw new ProviderError('unavailable', 'Microsoft Graph created an event without an id')
  }
  // Graph answers the new event in the zones it was given: UTC for single events
  const event = microsoftEvents.parseEvent(created)
  // Graph and the database have no `undefined`
  // eslint-disable-next-line unicorn/no-null
  return { id: created.id, version: created.changeKey ?? null, ...(event ? { event } : {}) }
}

async function updateEvent(
  connection: Connection,
  eventId: string,
  content: Partial<EventContent>,
): Promise<{ version: string | null }> {
  const updated = await run(connection, 'update an event', session =>
    session.api.me.events
      .byEventId(eventId)
      .patch(graphContent(content), { headers: BY_IMMUTABLE_ID }),
  )
  // Graph and the database have no `undefined`
  // eslint-disable-next-line unicorn/no-null
  return { version: updated?.changeKey ?? null }
}

async function deleteEvent(connection: Connection, eventId: string): Promise<void> {
  await run(connection, 'delete an event', session =>
    session.api.me.events
      .byEventId(eventId)
      .delete({ headers: BY_IMMUTABLE_ID })
      .catch((error: unknown) => {
        // Deleted already, for example in Outlook
        if (graphClient.statusOf(error) !== httpStatus.notFound) {
          throw error
        }
      }),
  )
}

async function findOccurrence(
  connection: Connection,
  { seriesId, date, timeZone }: { seriesId: string; date: string; timeZone: string },
): Promise<string | undefined> {
  // A day either side in UTC, then the occurrence whose local start falls on the date
  const day = Date.parse(`${date}T00:00:00Z`)
  const page = await run(connection, 'find an occurrence', session =>
    session.api.me.events.byEventId(seriesId).instances.get({
      queryParameters: {
        startDateTime: new Date(day - calendarTime.MILLISECONDS_PER_DAY).toISOString(),
        endDateTime: new Date(day + 2 * calendarTime.MILLISECONDS_PER_DAY).toISOString(),
        select: ['id', 'start'],
      },
      headers: inZone(timeZone),
    }),
  )
  const found = (page?.value ?? []).find(entry => entry.start?.dateTime?.startsWith(date))
  return found?.id ?? undefined
}

/** Creates the Microsoft Graph calendar provider. */
function createMicrosoftCalendarProvider({
  now = () => new Date(),
}: Dependencies = {}): CalendarProvider {
  /**
   * Per series: its own start and end, and its next occurrences, both in the series' zone,
   * in one batch.
   */
  function zonedTimings(
    connection: Connection,
    calendarOf: CalendarOf,
    series: readonly Series[],
  ): Promise<Map<string, { master: SdkEvent; next: SdkEvent | undefined }>> {
    const from = now()
    const until = new Date(
      from.getTime() + calendarTime.NEXT_OCCURRENCE_DAYS * calendarTime.MILLISECONDS_PER_DAY,
    )
    return run(connection, 'read a series', async session => {
      const requests = series.map(entry => {
        const headers = inZone(entry.recurrenceTimeZone ?? 'UTC')
        const event = calendarOf(session.api).events.byEventId(entry.id)
        return {
          master: event.toGetRequestInformation({
            queryParameters: { select: ['start', 'end'] },
            headers,
          }),
          occurrences: event.instances.toGetRequestInformation({
            queryParameters: {
              startDateTime: from.toISOString(),
              endDateTime: until.toISOString(),
              select: ['start', 'end'],
            },
            headers,
          }),
        }
      })
      // The masters first, then the occurrences, each in the order of the series
      const answers = await session.batch([
        ...requests.map(({ master }) => master),
        ...requests.map(({ occurrences }) => occurrences),
      ])
      return new Map(
        series.map((entry, index) => {
          const master = answers[index]
          const occurrences = answers[series.length + index]
          // Failing here rather than copying the series from its first occurrence years ago
          const instances = occurrences?.read<SdkEventCollectionResponse>(
            createEventCollectionResponseFromDiscriminatorValue,
          )
          const next = microsoftEvents.firstOccurrence(instances?.value ?? [])
          const own = master?.read<SdkEvent>(createEventFromDiscriminatorValue) ?? {}
          return [entry.id, { master: own, next }] as const
        }),
      )
    })
  }

  function reader(connection: Connection, calendarId: string): SourceReader {
    function calendarOf(api: SdkApi): ReturnType<CalendarOf> {
      return api.me.calendars.byCalendarId(calendarId)
    }

    async function getSeries(ids: readonly string[]): Promise<Series[]> {
      const masters = await seriesMasters(connection, calendarOf, ids)
      return masters
        .map(master => microsoftEvents.parseSeries(master))
        .filter(entry => entry !== undefined)
    }

    return {
      listEvents: range => readView(connection, calendarOf, range),
      getSeries,
      async getSeriesContent(ids) {
        const masters = await seriesMasters(connection, calendarOf, ids)
        const series = masters.flatMap(master => {
          const parsed = microsoftEvents.parseSeries(master)
          return parsed ? [{ parsed, master }] : []
        })
        if (series.length === 0) {
          return []
        }
        const timings = await zonedTimings(
          connection,
          calendarOf,
          series.map(({ parsed }) => parsed),
        )
        return series.flatMap(({ parsed, master }) => {
          const timing = timings.get(parsed.id)
          const content =
            timing && microsoftEvents.seriesContent(master, timing.master, timing.next)
          return content ? [{ ...parsed, content }] : []
        })
      },
      getEvents: ids =>
        eventsById(connection, ids, {
          request: (api, id) =>
            calendarOf(api)
              .events.byEventId(id)
              .toGetRequestInformation({
                queryParameters: { select: [...DETAIL_FIELDS] },
                headers: BY_IMMUTABLE_ID,
              }),
          parse: microsoftEvents.parseDetailed,
        }),
    }
  }

  return {
    calendarScopes: ['Calendars.ReadWrite'],
    listCalendars,
    reader,
    listMainEvents: (connection, range) => readView(connection, undefined, range),
    getMainEvents: (connection, ids) =>
      eventsById(connection, ids, {
        request: (api, id) =>
          api.me.events.byEventId(id).toGetRequestInformation({
            queryParameters: { select: [...EVENT_FIELDS] },
            headers: BY_IMMUTABLE_ID,
          }),
        parse: microsoftEvents.parseEvent,
      }),
    createEvent,
    updateEvent,
    deleteEvent,
    findOccurrence,
  }
}

export default createMicrosoftCalendarProvider
