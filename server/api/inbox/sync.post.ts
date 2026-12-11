import { defineEventHandler, readValidatedBody } from 'h3'
import inboxSchemas from '#shared/schemas/inbox'
import requireUser from '../../utils/require-user'
import toApiError from '../../utils/to-api-error'
import useServices from '../../utils/api-services'

/** One sync step for each of the signed-in user's mailboxes; with `start`, the starting batch. */
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  const request = await readValidatedBody(event, body => inboxSchemas.syncRequest.parse(body))
  const { mailboxesOf, ranking } = useServices(event)
  try {
    return await ranking.sync(await mailboxesOf(user.id), request)
  } catch (error) {
    throw toApiError(error)
  }
})
