import type { CalendarContext, CalendarProvider } from './types'
import type { TokenSource } from '../accounts/types'
import connections from '../accounts/connections'
import readers from './readers'

interface Dependencies {
  db: CalendarContext['db']
  /** Calendar adapters by provider id. */
  providers: Readonly<Record<string, CalendarProvider>>
  tokens: TokenSource
}

/**
 * The calendar context of the user's request: their calendar accounts and the main one.
 * Without an account with a calendar, Linelo has no calendar access: `consent`.
 */
async function loadContext(
  { db, providers, tokens }: Dependencies,
  { userId, now }: { userId: string; now: Date },
): Promise<CalendarContext> {
  const accounts = await connections.loadCalendarAccounts({ db, providers, tokens }, userId)
  return { db, accounts, main: readers.mainAccount(accounts), now }
}

export default loadContext
