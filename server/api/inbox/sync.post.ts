import defineApiHandler from '../../utils/define-api-handler'
import inbox from '../../mail/inbox'
import sync from '../../ranking/sync'

/** One sync step for each of the signed-in user's mailboxes; with `start`, the starting batch. */
export default defineApiHandler({
  body: inbox.validateSync,
  run: async ({ user, services }, request) => ({
    result: 'ok',
    body: await sync.stepAll(await services.rankingOf(user.id), request),
  }),
})
