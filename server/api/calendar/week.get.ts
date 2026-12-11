import { defineEventHandler, getValidatedQuery } from 'h3'
import calendarSchemas from '#shared/schemas/calendar'
import requireUser from '../../utils/require-user'
import toApiError from '../../utils/to-api-error'
import useServices from '../../utils/api-services'
import week from '../../calendar/week'

/** The main calendar's events in the range, with the suggestions of the user's other calendars. */
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  const range = await getValidatedQuery(event, query => calendarSchemas.weekRange.parse(query))
  try {
    return await week.load(await useServices(event).calendarOf(user.id), user.id, range)
  } catch (error) {
    throw toApiError(error)
  }
})
