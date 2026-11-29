/** The server's calendar layer. Everything provider-specific lives behind `CalendarProvider` and `SourceReader`. */

import type { CalendarEvent, TimeRange } from '#shared/api/calendar'
import type { Connection } from '../mail/types'
import type { Gone } from '#shared/utils/is-gone'
import type createDatabase from '../db/client'

/** What goes into a copy, in the provider's own time representation. */
export interface EventContent {
  subject: string
  body: { contentType: 'html' | 'text'; content: string }
  start: { dateTime: string; timeZone: string }
  end: { dateTime: string; timeZone: string }
  isAllDay: boolean
  location?: string
  /** The provider's recurrence, copied verbatim. */
  recurrence?: unknown
}

/** A single event with what a copy of it needs. */
export interface DetailedEvent extends CalendarEvent {
  /** A series master rather than a single event: copy it through `getSeriesContent`. */
  seriesMaster: boolean
  content: EventContent
}

/** What a copy is made from: a single event, or a series (through its master). */
export type CopyTarget =
  | { kind: 'single'; event: DetailedEvent }
  | { kind: 'series'; series: SeriesWithContent }

/** A recurring series, read from its master. */
export interface Series {
  id: string
  version: string | null
  cancelled: boolean
  /** Graph's patternedRecurrence, copied verbatim. */
  recurrence: unknown
  recurrenceTimeZone?: string
  /** "Every week on Monday, until 20 Dec" */
  summary: string
  /** `YYYY-MM-DD`, in the recurrence's zone. */
  cancelledDates: string[]
}

/** A series with what a copy needs: subject, body, location, and the next occurrence's local times. */
export interface SeriesWithContent extends Series {
  content: EventContent
}

/** Reads one source, whatever its kind. `suggestions.ts` and `sync.ts` see sources only through this. */
export interface SourceReader {
  /** Occurrences and single events in the range. Series occurrences carry `seriesMasterId`. */
  listEvents: (range: TimeRange) => Promise<CalendarEvent[]>
  /** Series masters by id (batched). Missing ids are left out. */
  getSeries: (ids: readonly string[]) => Promise<Series[]>
  /** Series masters by id with the content of a copy that starts at the next occurrence. Missing ids are left out. */
  getSeriesContent: (ids: readonly string[]) => Promise<SeriesWithContent[]>
  /** Single events, occurrences or series masters by id (batched); `gone` for a 404. */
  getEvents: (ids: readonly string[]) => Promise<(DetailedEvent | Gone)[]>
}

/** A calendar of the account, as its provider lists it. */
export interface ProviderCalendar {
  externalId: string
  name: string
  isDefault: boolean
}

/** The account's calendar provider: lists its calendars, reads them, and writes the main calendar. */
export interface CalendarProvider {
  /** Requested at sign-in on top of the mail scopes. */
  calendarScopes: readonly string[]
  listCalendars: (connection: Connection) => Promise<ProviderCalendar[]>
  /** A reader for one of the account's calendars (kind `outlook`). */
  reader: (connection: Connection, calendarId: string) => SourceReader
  /** Events of the main calendar in the range, for the week list and the already-present check. */
  listMainEvents: (connection: Connection, range: TimeRange) => Promise<CalendarEvent[]>
  /** Events of the main calendar by id (batched): the copies, to compare and to name them. */
  getMainEvents: (
    connection: Connection,
    ids: readonly string[],
  ) => Promise<(CalendarEvent | Gone)[]>
  /**
   * Creates the copy; one copy for a retried `transactionId`. `event` is the copy as the
   * provider stored it, when it answered with times the app can read (in UTC).
   */
  createEvent: (
    connection: Connection,
    content: EventContent,
    transactionId: string,
  ) => Promise<{ id: string; version: string | null; event?: CalendarEvent }>
  updateEvent: (
    connection: Connection,
    eventId: string,
    content: Partial<EventContent>,
  ) => Promise<{ version: string | null }>
  /** A 404 counts as done. */
  deleteEvent: (connection: Connection, eventId: string) => Promise<void>
  /** The occurrence of a (copied) series on a date in the series' zone, to delete it. */
  findOccurrence: (
    connection: Connection,
    occurrence: { seriesId: string; date: string; timeZone: string },
  ) => Promise<string | undefined>
}

/** A connected account with a calendar adapter. */
export interface CalendarAccount {
  providerId: string
  provider: CalendarProvider
  connection: Connection
}

/**
 * What a calendar module answers a route: a result with its body, or a refusal with a
 * sentence saying what was wrong. `server/utils/define-api-handler.ts` turns them into HTTP
 * statuses (`ok` 200, `created` 201, `done` 204; `invalid` 400, `not-found` 404, `conflict`
 * 409). Failed provider calls are thrown.
 */
export type Outcome<Body = undefined> =
  | { result: 'ok' | 'created' | 'done'; body: Body }
  | { refusal: 'invalid' | 'not-found' | 'conflict'; message: string }

/** What the calendar modules work with for a request: the user's database and accounts, and now. */
export interface CalendarContext {
  db: ReturnType<typeof createDatabase>['db']
  /** The user's accounts with a calendar adapter, oldest first. */
  accounts: readonly CalendarAccount[]
  /** The first of them: its default calendar is the main calendar, where copies go (`readers.mainAccount`). */
  main: CalendarAccount
  now: Date
}
