import defineApiHandler, { described } from '../../utils/define-api-handler'
import decisions from '../../calendar/decisions'

/** Accepts a suggestion (a copy in the main calendar) or dismisses it. */
export default defineApiHandler({
  body: body => described('request', decisions.parseRequest(body)),
  run: async ({ user, services }, decision) =>
    decisions.decide(await services.calendarOf(user.id), user.id, decision),
})
