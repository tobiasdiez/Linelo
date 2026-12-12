import type { DecisionRequest, SourceKind, SourceRequest, TimeRange } from '../api/calendar'
import calendarTime from '../utils/calendar-time'
import isUuid from '../utils/is-uuid'
import { z } from 'zod'

/** Graph's ids (and the demo's) are base64url-like: letters, digits, `-`, `_`, `=`, `+`. They end up in Graph paths. */
const EVENT_ID = /^[\w=+-]{1,1024}$/
/** The kinds this round reads. */
const READABLE_KINDS = ['outlook'] as const satisfies readonly SourceKind[]
const NO_CALENDAR = 'externalId must name one of your calendars'
/** A week, with room for the hour a DST change adds. */
const MAX_RANGE_DAYS = 8
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/
const RANGE_PROBLEM = 'from and to must be ISO instants, from before to, at most 8 days apart'

function isInstant(value: string): boolean {
  return INSTANT.test(value) && !Number.isNaN(Date.parse(value))
}

function isWeekLong({ from, to }: TimeRange): boolean {
  const length = Date.parse(to) - Date.parse(from)
  return length > 0 && length <= MAX_RANGE_DAYS * calendarTime.MILLISECONDS_PER_DAY
}

/** The body of `POST /api/calendar/decisions`. */
const decisionRequest: z.ZodType<DecisionRequest> = z.object(
  {
    sourceId: z.string().refine(isUuid, 'sourceId must be the id of one of your calendar sources'),
    eventId: z.string().regex(EVENT_ID, 'eventId must be an event id'),
    decision: z.enum(['accept', 'dismiss'], "decision must be 'accept' or 'dismiss'"),
  },
  'The body must be a JSON object',
)

/** The body of `POST /api/calendars/sources`. */
const sourceRequest: z.ZodType<SourceRequest> = z.object(
  {
    kind: z.enum(READABLE_KINDS, 'Unknown calendar kind'),
    externalId: z.string(NO_CALENDAR).min(1, NO_CALENDAR),
  },
  NO_CALENDAR,
)

/** `?from=&to=` of `GET /api/calendar/week`: two instants, `to` after `from`, at most 8 days apart. */
const weekRange: z.ZodType<TimeRange> = z
  .object({
    from: z.string(RANGE_PROBLEM).refine(isInstant, RANGE_PROBLEM),
    to: z.string(RANGE_PROBLEM).refine(isInstant, RANGE_PROBLEM),
  })
  .refine(isWeekLong, RANGE_PROBLEM)

/** The requests of the calendar routes. */
const calendarSchemas = { decisionRequest, sourceRequest, weekRange }

export default calendarSchemas
