import type { CalendarContext, CalendarProvider } from './types'
import type { AccountsContext } from '../accounts/types'
import connections from '../accounts/connections'
import readers from './readers'

/**
 * The calendar context of the user's request: their calendar accounts and the main one.
 * Without an account with a calendar, Linelo has no calendar access: `consent`.
 */
async function loadContext(
  context: AccountsContext<CalendarProvider>,
  { userId, now }: { userId: string; now: Date },
): Promise<CalendarContext> {
  const accounts = await connections.loadCalendarAccounts(context, userId)
  return { db: context.db, accounts, main: readers.mainAccount(accounts), now }
}

export default loadContext
