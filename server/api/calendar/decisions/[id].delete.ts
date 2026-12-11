import { defineEventHandler, getRouterParam, sendNoContent } from 'h3'
import decisions from '../../../calendar/decisions'
import requireUser from '../../../utils/require-user'
import toApiError from '../../../utils/to-api-error'
import useServices from '../../../utils/api-services'

/** Undoes a decision: the copy is deleted, and the event is suggested again. */
export default defineEventHandler(async (event): Promise<undefined> => {
  const user = await requireUser(event)
  try {
    const context = await useServices(event).calendarOf(user.id)
    await decisions.undo(context, user.id, getRouterParam(event, 'id'))
    sendNoContent(event)
  } catch (error) {
    throw toApiError(error)
  }
})
