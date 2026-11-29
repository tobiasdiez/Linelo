import defineApiHandler from '../../../utils/define-api-handler'
import isUuid from '#shared/utils/is-uuid'
import sources from '../../../calendar/sources'

/** Stops suggesting from a calendar. Its decisions stay, so adding it again offers nothing twice. */
export default defineApiHandler({
  run: async ({ user, params: { id }, services }) =>
    // The id names a row: anything but a UUID names none
    isUuid(id)
      ? sources.remove(await services.calendarOf(user.id), user.id, id)
      : { refusal: 'not-found', message: 'No such calendar source' },
})
