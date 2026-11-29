import defineApiHandler from '../../utils/define-api-handler'
import readState from '../../mail/read-state'

/** Marks messages read or unread in one of the signed-in user's mailboxes: resolved in the index, or back with Undo. */
export default defineApiHandler({
  body: readState.validate,
  run: async ({ user, services: { mailboxesOf, ranking } }, request) => {
    const apply = ranking.recording(readState.apply, ({ accountId, messageIds, read }) => ({
      accountId,
      messageIds,
      resolved: read,
    }))
    await apply(await mailboxesOf(user.id), request)
    return { result: 'done', body: undefined }
  },
})
