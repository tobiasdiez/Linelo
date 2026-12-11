import { defineEventHandler, readValidatedBody, sendNoContent } from 'h3'
import inboxSchemas from '#shared/schemas/inbox'
import readState from '../../mail/read-state'
import requireUser from '../../utils/require-user'
import toApiError from '../../utils/to-api-error'
import useServices from '../../utils/api-services'

/** Marks messages read or unread in one of the signed-in user's mailboxes: resolved in the index, or back with Undo. */
export default defineEventHandler(async (event): Promise<undefined> => {
  const user = await requireUser(event)
  const request = await readValidatedBody(event, body => inboxSchemas.readStateRequest.parse(body))
  const { mailboxesOf, ranking } = useServices(event)
  const apply = ranking.recording(readState.apply, ({ accountId, messageIds, read }) => ({
    accountId,
    messageIds,
    resolved: read,
  }))
  try {
    await apply(await mailboxesOf(user.id), request)
    sendNoContent(event)
  } catch (error) {
    throw toApiError(error)
  }
})
