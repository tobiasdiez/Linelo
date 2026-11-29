import type { ApiServices, ApiUser } from './define-api-handler'
import auth from './auth'
import calendar from './calendar'
import mail from './mail'
import ranking from './ranking'

/** The signed-in user of the request with these headers, from the Better Auth session. */
async function userOf(headers: Headers): Promise<ApiUser | undefined> {
  const session = await auth.api.getSession({ headers })
  return session?.user
}

/** The services the API handlers reach the server through, wired from the environment. */
const services: ApiServices = {
  userOf,
  mailOf: mail.contextOf,
  calendarOf: calendar.contextOf,
  rankingOf: ranking.contextOf,
}

export default services
