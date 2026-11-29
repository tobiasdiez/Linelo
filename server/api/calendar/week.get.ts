import defineApiHandler, { described } from '../../utils/define-api-handler'
import week from '../../calendar/week'

/** The main calendar's events in the range, with the suggestions of the user's other calendars. */
export default defineApiHandler({
  query: query => described('query', week.parseRange(query)),
  run: async ({ user, services }, range) =>
    week.load(await services.calendarOf(user.id), user.id, range),
})
