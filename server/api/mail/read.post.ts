import defineApiHandler from '../../utils/define-api-handler'
import readState from '../../mail/read-state'
import resolutions from '../../ranking/resolutions'

/** Marks messages read or unread in one of the signed-in user's mailboxes: resolved in the index, or back with Undo. */
export default defineApiHandler({
  body: readState.validate,
  run: async ({ user, services }, request) => {
    const ranking = await services.rankingOf(user.id)
    const apply = resolutions.recording(
      ranking,
      readState.apply,
      ({ accountId, messageIds, read }) => ({
        accountId,
        messageIds,
        resolved: read,
      }),
    )
    await apply(request)
    return { result: 'done', body: undefined }
  },
})
