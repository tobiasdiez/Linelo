import { defineEventHandler } from 'h3'
import requireUser from '../../utils/require-user'
import sources from '../../calendar/sources'
import toApiError from '../../utils/to-api-error'
import useServices from '../../utils/api-services'

/** The calendars of the user's account, for the picker: the main one, and which others are sources. */
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  try {
    return await sources.listAvailable(await useServices(event).calendarOf(user.id), user.id)
  } catch (error) {
    throw toApiError(error)
  }
})
