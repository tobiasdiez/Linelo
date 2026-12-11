/** The calendar on the wire: its requests and answers, and the events and suggestions they carry. */

import type { Participant } from './inbox'

/** How a source is read. Only calendars in the account's own calendar list this round. */
export type SourceKind = 'outlook'

/** An instant range, `to` exclusive, as ISO 8601 instants. */
export interface TimeRange {
  from: string
  to: string
}

/** An event as the app shows it. Instants in UTC; all-day events carry dates. */
export interface CalendarEvent {
  id: string
  /** Set on the occurrences of a series. */
  seriesMasterId?: string
  /** The same meeting in two calendars has the same one; different for each occurrence of a series. */
  iCalUId: string
  title: string
  /** ISO instant, or `YYYY-MM-DD` when `allDay`. */
  start: string
  /** Exclusive, in the same form as `start`. */
  end: string
  allDay: boolean
  location?: string
  cancelled: boolean
  /** Marked personal, private or confidential. */
  private: boolean
  /** A moved single occurrence of a series. */
  exception: boolean
  /** Changes whenever the event changes (Graph's changeKey); `null` when the provider sent none. */
  version: string | null
  /** Opens the event in Outlook on the web. */
  webLink?: string
  /** The zone the event was created in, for all-day copies. */
  originalTimeZone?: string
}

/** An event of the week list; a copy names its source. */
export interface WeekEvent extends CalendarEvent {
  source?: { name: string }
}

/** An undecided event of a source, shown in place in the week. */
export interface CalendarSuggestion {
  /** `<sourceId>:<sourceEventId>`; for a series, its master's id. */
  key: string
  sourceId: string
  /** What a decision names: the event, or for a series its master. */
  eventId: string
  source: { name: string }
  /** For a series, its first occurrence in the range. */
  event: CalendarEvent
  series?: { summary: string }
  /** One of your own events overlaps it. */
  overlaps: boolean
}

/** `GET /api/calendar/week` */
export interface WeekResponse {
  events: WeekEvent[]
  suggestions: CalendarSuggestion[]
  /** An undecided event waits in a later week, within the next 30 days. */
  moreLater: boolean
  /** Names of sources that did not answer; their suggestions are missing. */
  unreachable: string[]
  /** How many other calendars the user chose; never shown, it tells "none chosen" and "none answered" apart. */
  sourceCount: number
}

/** A copy that was removed because its source event was cancelled. */
export interface Removal {
  title: string
  source: string
}

/** `POST /api/calendar/sync` */
export interface CalendarSyncResponse {
  updated: number
  removed: Removal[]
  unreachable: string[]
}

/** What the user says about a suggestion, on the wire. */
export type DecisionVerb = 'accept' | 'dismiss'

/** What is stored about an event: `accept` stores `accepted`, `dismiss` stores `dismissed`. */
export type Decision = 'accepted' | 'dismissed'

/** `POST /api/calendar/decisions` */
export interface DecisionRequest {
  sourceId: string
  eventId: string
  decision: DecisionVerb
}

export interface DecisionResponse {
  id: string
  decision: Decision
  /** The copy, for the week list; missing for a series, whose occurrences come with the next week answer. */
  event?: WeekEvent
}

/** A calendar in the picker. */
export interface ListedCalendar {
  kind: SourceKind
  externalId: string
  name: string
  /** The account's default calendar: shown, and where copies go. Not a source. */
  main: boolean
  /** Set when the calendar is a source. */
  sourceId?: string
}

/** `GET /api/calendars` */
export interface CalendarsResponse {
  account: { id: string; address: Participant }
  calendars: ListedCalendar[]
}

/** `POST /api/calendars/sources` */
export interface SourceRequest {
  kind: SourceKind
  externalId: string
}

export interface SourceResponse {
  id: string
  name: string
}
