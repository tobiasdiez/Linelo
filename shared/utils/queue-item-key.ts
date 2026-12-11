import type { Thread } from '../api/inbox'
import latestUnreadMessage from './latest-unread-message'

/**
 * The key of the decision on `thread`: the thread plus its latest unread message.
 * See `QueueItem.key`.
 */
function queueItemKey(thread: Thread): string {
  return `${thread.id}:${latestUnreadMessage(thread).id}`
}

export default queueItemKey
