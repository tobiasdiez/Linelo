import type {
  ForwardRequest,
  InboxSyncRequest,
  ReadStateRequest,
  ReplyRequest,
} from '#shared/api/inbox'

/** The inbox's endpoints; the specs' fake serves the same paths. */
const paths = {
  queue: '/api/inbox',
  sync: '/api/inbox/sync',
  read: '/api/mail/read',
  reply: '/api/mail/reply',
  forward: '/api/mail/forward',
} as const

interface QueueQuery {
  limit: number
  /** The first request of a session. */
  start?: boolean
}

/**
 * The inbox and mail endpoints, answering what Nitro infers for each route. During server
 * rendering, it forwards the request's cookie; in the browser, it is `$fetch`.
 */
function useInboxApi() {
  const fetch = useRequestFetch()
  return {
    /** `GET /api/inbox`: the queue, `limit` items at most. */
    queue: ({ limit, start = false }: QueueQuery) =>
      fetch(paths.queue, { query: start ? { limit, start: 1 } : { limit } }),
    /** `POST /api/inbox/sync`: one step of the sync. */
    sync: (body: InboxSyncRequest) => fetch(paths.sync, { method: 'POST', body }),
    /** `POST /api/mail/read`: marks messages read or unread. */
    setRead: (body: ReadStateRequest) => fetch(paths.read, { method: 'POST', body }),
    /** `POST /api/mail/reply` */
    reply: (body: ReplyRequest) => fetch(paths.reply, { method: 'POST', body }),
    /** `POST /api/mail/forward` */
    forward: (body: ForwardRequest) => fetch(paths.forward, { method: 'POST', body }),
  }
}

useInboxApi.paths = paths

export default useInboxApi
