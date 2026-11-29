import defineApiHandler from '../../utils/define-api-handler'
import outgoing from '../../mail/outgoing'
import resolutions from '../../ranking/resolutions'

/** Forwards a message from one of the signed-in user's mailboxes, then marks the thread as read and resolves it in the index. */
export default defineApiHandler({
  body: outgoing.validateForward,
  run: async ({ user, services }, request) => {
    const ranking = await services.rankingOf(user.id)
    const forward = resolutions.recording(
      ranking,
      outgoing.forward,
      ({ accountId, markAsRead }) => ({
        accountId,
        messageIds: markAsRead,
        resolved: true,
      }),
    )
    await forward(request)
    return { result: 'done', body: undefined }
  },
})
