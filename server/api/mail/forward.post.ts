import defineApiHandler from '../../utils/define-api-handler'
import outgoing from '../../mail/outgoing'

/** Forwards a message from one of the signed-in user's mailboxes, then marks the thread as read and resolves it in the index. */
export default defineApiHandler({
  body: outgoing.validateForward,
  run: async ({ user, services: { mailboxesOf, ranking } }, request) => {
    const forward = ranking.recording(outgoing.forward, ({ accountId, markAsRead }) => ({
      accountId,
      messageIds: markAsRead,
      resolved: true,
    }))
    await forward(await mailboxesOf(user.id), request)
    return { result: 'done', body: undefined }
  },
})
