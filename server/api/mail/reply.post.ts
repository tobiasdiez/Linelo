import { defineEventHandler, readValidatedBody, sendNoContent } from 'h3'
import inboxSchemas from '#shared/schemas/inbox'
import outgoing from '../../mail/outgoing'
import requireUser from '../../utils/require-user'
import resolutions from '../../ranking/resolutions'
import toApiError from '../../utils/to-api-error'
import useServices from '../../utils/api-services'

/** Sends a reply from one of the signed-in user's mailboxes, then marks the thread as read and resolves it in the index. */
export default defineEventHandler(async (event): Promise<undefined> => {
  const user = await requireUser(event)
  const request = await readValidatedBody(event, body => inboxSchemas.replyRequest.parse(body))
  const { rankingOf } = useServices(event)
  try {
    const ranking = await rankingOf(user.id)
    const reply = resolutions.recording(ranking, outgoing.reply, ({ accountId, markAsRead }) => ({
      accountId,
      messageIds: markAsRead,
      resolved: true,
    }))
    await reply(request)
    sendNoContent(event)
  } catch (error) {
    throw toApiError(error)
  }
})
