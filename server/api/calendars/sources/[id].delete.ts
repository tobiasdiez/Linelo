import { defineEventHandler, getRouterParam, sendNoContent } from 'h3'
import requireUser from '../../../utils/require-user'
import sources from '../../../calendar/sources'
import toApiError from '../../../utils/to-api-error'
import useServices from '../../../utils/api-services'

/** Stops suggesting from a calendar. Its decisions stay, so adding it again offers nothing twice. */
export default defineEventHandler(async (event): Promise<undefined> => {
  const user = await requireUser(event)
  try {
    const context = await useServices(event).calendarOf(user.id)
    await sources.remove(context, user.id, getRouterParam(event, 'id'))
    sendNoContent(event)
  } catch (error) {
    throw toApiError(error)
  }
})
