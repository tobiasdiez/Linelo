import type { Message, Thread } from '../api/inbox'

/** The message being decided: the newest one in the thread. */
function latestMessage(thread: Thread): Message {
  return thread.messages.at(-1) ?? thread.messages[0]
}

export default latestMessage
