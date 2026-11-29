import defineApiHandler from '../utils/define-api-handler'
import inbox from '../mail/inbox'

/** The signed-in user's queue, from the index of unread mail; `start` on the first request of a session. */
export default defineApiHandler({
  query: query => ({
    value: { limit: inbox.parseLimit(query.limit), start: inbox.parseStart(query.start) },
  }),
  run: async ({ user, services }, request) => ({
    result: 'ok',
    body: await services.ranking.loadQueue(await services.mailboxesOf(user.id), request),
  }),
})
