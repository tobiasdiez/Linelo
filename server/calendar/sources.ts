import type { CalendarContext, ProviderCalendar } from './types'
import type {
  CalendarsResponse,
  ListedCalendar,
  SourceKind,
  SourceRequest,
  SourceResponse,
} from '#shared/api/calendar'
import { and, asc, eq, isNull } from 'drizzle-orm'
import RefusalError from './refusal-error'
import { calendarSources } from '../db/schema'
import isUuid from '#shared/utils/is-uuid'
import { z } from 'zod'

type SourceRow = typeof calendarSources.$inferSelect

/** The kinds this round reads. */
const READABLE_KINDS = ['outlook'] as const satisfies readonly SourceKind[]

const NO_CALENDAR = 'externalId must name one of your calendars'

/** The body of `POST /api/calendars/sources`. */
const sourceRequest: z.ZodType<SourceRequest> = z.object(
  {
    kind: z.enum(READABLE_KINDS, 'Unknown calendar kind'),
    externalId: z.string(NO_CALENDAR).min(1, NO_CALENDAR),
  },
  NO_CALENDAR,
)

/** The user's sources that are not removed, oldest first. */
function active(db: CalendarContext['db'], userId: string): Promise<SourceRow[]> {
  return db
    .select()
    .from(calendarSources)
    .where(and(eq(calendarSources.userId, userId), isNull(calendarSources.removedAt)))
    .orderBy(asc(calendarSources.createdAt))
}

/** The user's source rows of an account, removed ones included. */
function rowsOf(
  db: CalendarContext['db'],
  userId: string,
  accountId: string,
): Promise<SourceRow[]> {
  return db
    .select()
    .from(calendarSources)
    .where(
      and(
        eq(calendarSources.userId, userId),
        eq(calendarSources.kind, 'outlook'),
        eq(calendarSources.accountId, accountId),
      ),
    )
}

/** A calendar as the picker lists it: the main one, or another one with the source it is, if any. */
function listedOf(calendar: ProviderCalendar, row: SourceRow | undefined): ListedCalendar {
  const listed: ListedCalendar = {
    kind: 'outlook',
    externalId: calendar.externalId,
    name: calendar.name,
    main: calendar.isDefault,
  }
  return !calendar.isDefault && row && row.removedAt === null
    ? { ...listed, sourceId: row.id }
    : listed
}

/**
 * The main account's calendars for the picker: the default one marked `main`, then the
 * others with the source they are, if any. Cached names are refreshed; a source the
 * account no longer lists (sharing stopped) stays listed, so it can be removed.
 */
async function listAvailable(
  { db, main }: CalendarContext,
  userId: string,
): Promise<CalendarsResponse> {
  const accountId = main.connection.account.id
  const [calendars, rows] = await Promise.all([
    main.provider.listCalendars(main.connection),
    rowsOf(db, userId, accountId),
  ])
  const rowsById = new Map(rows.map(row => [row.externalId, row]))
  const renamed = calendars.filter(calendar => {
    const row = rowsById.get(calendar.externalId)
    return row !== undefined && row.name !== calendar.name
  })
  await Promise.all(
    renamed.map(calendar =>
      db
        .update(calendarSources)
        .set({ name: calendar.name })
        .where(
          and(
            eq(calendarSources.userId, userId),
            eq(calendarSources.kind, 'outlook'),
            eq(calendarSources.externalId, calendar.externalId),
          ),
        ),
    ),
  )
  const listed = calendars
    .toSorted((first, second) => Number(second.isDefault) - Number(first.isDefault))
    .map(calendar => listedOf(calendar, rowsById.get(calendar.externalId)))
  const known = new Set(calendars.map(calendar => calendar.externalId))
  const unlisted = rows
    .filter(row => row.removedAt === null && !known.has(row.externalId))
    .map(row => listedOf({ externalId: row.externalId, name: row.name, isDefault: false }, row))
  return {
    account: { id: accountId, address: main.connection.account.address },
    calendars: [...listed, ...unlisted],
  }
}

/**
 * Makes a calendar of the main account a source, or makes a removed one active again (its
 * decisions stayed, so nothing is offered twice). Adding a source twice answers the same id.
 */
async function add(
  { db, main }: CalendarContext,
  userId: string,
  { kind, externalId }: SourceRequest,
): Promise<SourceResponse> {
  const calendars = await main.provider.listCalendars(main.connection)
  const calendar = calendars.find(entry => entry.externalId === externalId)
  if (!calendar) {
    throw new RefusalError('not-found', 'No such calendar')
  }
  if (calendar.isDefault) {
    throw new RefusalError('invalid', 'That is your main calendar')
  }
  const accountId = main.connection.account.id
  const [row] = await db
    .insert(calendarSources)
    .values({ userId, kind, accountId, externalId, name: calendar.name })
    .onConflictDoUpdate({
      target: [calendarSources.userId, calendarSources.kind, calendarSources.externalId],
      // JSON and the database have no `undefined`
      // eslint-disable-next-line unicorn/no-null
      set: { removedAt: null, name: calendar.name, accountId },
    })
    .returning({ id: calendarSources.id, name: calendarSources.name })
  if (!row) {
    throw new Error('Adding the calendar source returned no row')
  }
  return row
}

/** Removes a source softly: its decisions stay. Removing it twice is fine. */
async function remove(
  { db, now }: CalendarContext,
  userId: string,
  id: string | undefined,
): Promise<void> {
  const noSuchSource = new RefusalError('not-found', 'No such calendar source')
  if (!isUuid(id)) {
    throw noSuchSource
  }
  const [row] = await db
    .select({ removedAt: calendarSources.removedAt })
    .from(calendarSources)
    .where(and(eq(calendarSources.id, id), eq(calendarSources.userId, userId)))
  if (!row) {
    throw noSuchSource
  }
  if (row.removedAt === null) {
    await db
      .update(calendarSources)
      .set({ removedAt: now })
      .where(and(eq(calendarSources.id, id), eq(calendarSources.userId, userId)))
  }
}

const sources = { sourceRequest, active, listAvailable, add, remove }

export default sources
