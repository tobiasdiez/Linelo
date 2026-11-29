import type { CalendarContext } from '../calendar/types'
import auth from './auth'
import calendarProviders from '../calendar/providers'
import createTokenSource from '../accounts/token-source'
import db from './db'
import loadContext from '../calendar/context'

const tokens = createTokenSource(auth)

/** The calendar context of the user's request, now (`server/calendar/context.ts`). */
function contextOf(userId: string): Promise<CalendarContext> {
  return loadContext(
    { db, providers: calendarProviders.providers, tokens },
    { userId, now: new Date() },
  )
}

const calendar = { contextOf }

export default calendar
