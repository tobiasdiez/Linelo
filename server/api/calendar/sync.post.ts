import calendarSync from '../../calendar/sync'
import defineApiHandler from '../../utils/define-api-handler'

/** Brings the copies in the main calendar in step with their sources. */
export default defineApiHandler({
  run: async ({ user, services }) => calendarSync.sync(await services.calendarOf(user.id), user.id),
})
