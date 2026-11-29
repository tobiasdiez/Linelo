import defineApiHandler, { described } from '../../utils/define-api-handler'
import sources from '../../calendar/sources'

/** Makes one of the account's calendars a source of suggestions. */
export default defineApiHandler({
  body: body => described('request', sources.parseRequest(body)),
  run: async ({ user, services }, source) =>
    sources.add(await services.calendarOf(user.id), user.id, source),
})
