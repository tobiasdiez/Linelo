import { defineEventHandler, readValidatedBody, setResponseStatus } from 'h3'
import calendarSchemas from '#shared/schemas/calendar'
import httpStatus from '#shared/utils/http-status'
import requireUser from '../../utils/require-user'
import sources from '../../calendar/sources'
import toApiError from '../../utils/to-api-error'
import useServices from '../../utils/api-services'

/** Makes one of the account's calendars a source of suggestions. */
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  const request = await readValidatedBody(event, body => calendarSchemas.sourceRequest.parse(body))
  try {
    const source = await sources.add(await useServices(event).calendarOf(user.id), user.id, request)
    setResponseStatus(event, httpStatus.created)
    return source
  } catch (error) {
    throw toApiError(error)
  }
})
