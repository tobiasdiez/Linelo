import defineApiHandler from '../../utils/define-api-handler'
import outgoing from '../../mail/outgoing'

/** Sends a reply from one of the signed-in user's mailboxes, then marks the thread as read and resolves it in the index. */
export default defineApiHandler({
  body: outgoing.validateReply,
  run: async ({ user, services: { mailboxesOf, ranking } }, request) => {
    const reply = ranking.recording(outgoing.reply, ({ accountId, markAsRead }) => ({
      accountId,
      messageIds: markAsRead,
      resolved: true,
    }))
    await reply(await mailboxesOf(user.id), request)
    return { result: 'done', body: undefined }
  },
})
