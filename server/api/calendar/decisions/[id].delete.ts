import decisions from '../../../calendar/decisions'
import defineApiHandler from '../../../utils/define-api-handler'
import isUuid from '#shared/utils/is-uuid'

/** Undoes a decision: the copy is deleted, and the event is suggested again. */
export default defineApiHandler({
  run: async ({ user, params: { id }, services }) =>
    // The id names a row: anything but a UUID names none
    isUuid(id)
      ? decisions.undo(await services.calendarOf(user.id), user.id, id)
      : { refusal: 'not-found', message: 'No such decision' },
})
