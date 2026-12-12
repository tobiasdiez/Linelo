import { defineEventHandler, getQuery } from 'h3'
import inbox from '../mail/inbox'
import queue from '../ranking/queue'
import requireUser from '../utils/require-user'
import toApiError from '../utils/to-api-error'
import useServices from '../utils/api-services'

/** The signed-in user's queue, from the index of unread mail; `start` on the first request of a session. */
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  const query = getQuery(event)
  const request = { limit: inbox.parseLimit(query.limit), start: inbox.parseStart(query.start) }
  const { rankingOf } = useServices(event)
  try {
    return await queue.load(await rankingOf(user.id), request)
  } catch (error) {
    throw toApiError(error)
  }
})
