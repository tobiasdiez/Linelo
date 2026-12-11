import { defineEventHandler, readValidatedBody, setResponseStatus } from 'h3'
import calendarSchemas from '#shared/schemas/calendar'
import decisions from '../../calendar/decisions'
import httpStatus from '#shared/utils/http-status'
import requireUser from '../../utils/require-user'
import toApiError from '../../utils/to-api-error'
import useServices from '../../utils/api-services'

/** Accepts a suggestion (a copy in the main calendar) or dismisses it. */
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  const request = await readValidatedBody(event, body =>
    calendarSchemas.decisionRequest.parse(body),
  )
  try {
    const context = await useServices(event).calendarOf(user.id)
    const decision = await decisions.decide(context, user.id, request)
    setResponseStatus(event, httpStatus.created)
    return decision
  } catch (error) {
    throw toApiError(error)
  }
})
