import type { CalendarContext } from '../calendar/types'
import type { H3Event } from 'h3'
import type { Mailbox } from '../mail/types'
import type ranking from './ranking'

/** The signed-in user, as the routes see them. */
export interface ApiUser {
  id: string
  name: string
  email: string
}

/**
 * What the routes reach the rest of the server through: `server/utils/services.ts` wires
 * it from the environment, `server/middleware/services.ts` puts it on every request, and
 * tests put fakes there instead.
 */
export interface ApiServices {
  /** The signed-in user of the request with these headers; `undefined` when signed out. */
  userOf: (headers: Headers) => Promise<ApiUser | undefined>
  /** The user's mail accounts, ready to be asked for mail. */
  mailboxesOf: (userId: string) => Promise<Mailbox[]>
  /** The user's calendar context; throws `consent` when no account has a calendar. */
  calendarOf: (userId: string) => Promise<CalendarContext>
  /** The ranking of the inbox (`server/utils/ranking.ts`). */
  ranking: typeof ranking
}

declare module 'h3' {
  interface H3EventContext {
    services?: ApiServices
  }
}

/** The services of the request (`ApiServices`). */
function useServices(event: H3Event): ApiServices {
  const { services } = event.context
  if (!services) {
    throw new Error('The request has no services (server/middleware/services.ts)')
  }
  return services
}

export default useServices
