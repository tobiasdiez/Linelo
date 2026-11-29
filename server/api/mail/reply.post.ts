import defineApiHandler from '../../utils/define-api-handler'
import outgoing from '../../mail/outgoing'
import resolutions from '../../ranking/resolutions'

/** Sends a reply from one of the signed-in user's mailboxes, then marks the thread as read and resolves it in the index. */
export default defineApiHandler({
  body: outgoing.validateReply,
  run: async ({ user, services }, request) => {
    const ranking = await services.rankingOf(user.id)
    const reply = resolutions.recording(ranking, outgoing.reply, ({ accountId, markAsRead }) => ({
      accountId,
      messageIds: markAsRead,
      resolved: true,
    }))
    await reply(request)
    return { result: 'done', body: undefined }
  },
})
