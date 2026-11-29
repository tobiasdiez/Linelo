import defineApiHandler from '../../utils/define-api-handler'
import sources from '../../calendar/sources'

/** The calendars of the user's account, for the picker: the main one, and which others are sources. */
export default defineApiHandler({
  run: async ({ user, services }) =>
    sources.listAvailable(await services.calendarOf(user.id), user.id),
})
