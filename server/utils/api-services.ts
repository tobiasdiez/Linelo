import type { CalendarContext } from '../calendar/types'
import type { H3Event } from 'h3'
import type { MailContext } from '../mail/types'
import type { RankingContext } from '../ranking/types'

/** The signed-in user, as the routes see them. */
export interface ApiUser {
  id: string
  name: string
  email: string
}

/**
 * What the routes reach the rest of the server through: wired from the environment and
 * put on every request by a middleware; tests put fakes there instead.
 */
export interface ApiServices {
  /** The signed-in user of the request with these headers; `undefined` when signed out. */
  userOf: (headers: Headers) => Promise<ApiUser | undefined>
  /** The user's mail context: their mail accounts, ready to be asked for mail. */
  mailOf: (userId: string) => Promise<MailContext>
  /** The user's calendar context; throws `consent` when no account has a calendar. */
  calendarOf: (userId: string) => Promise<CalendarContext>
  /** The user's ranking context: their mailboxes, with the index and the judges (`server/utils/ranking.ts`). */
  rankingOf: (userId: string) => Promise<RankingContext>
}

declare module 'h3' {
  interface H3EventContext {
    services?: ApiServices
  }
}

/** The services of the request. */
function useServices(event: H3Event): ApiServices {
  const { services } = event.context
  if (!services) {
    throw new Error('The request has no services')
  }
  return services
}

export default useServices
