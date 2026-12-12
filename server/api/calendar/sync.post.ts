import calendarSync from '../../calendar/sync'
import { defineEventHandler } from 'h3'
import requireUser from '../../utils/require-user'
import toApiError from '../../utils/to-api-error'
import useServices from '../../utils/api-services'

/** Brings the copies in the main calendar in step with their sources. */
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  try {
    return await calendarSync.sync(await useServices(event).calendarOf(user.id), user.id)
  } catch (error) {
    throw toApiError(error)
  }
})
