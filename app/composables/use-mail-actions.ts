import type {
  ForwardRequest,
  Participant,
  ReadStateRequest,
  ReplyRequest,
  Thread,
} from '#shared/api/inbox'
import type { ReplyRecipients } from '#shared/utils/reply-all-recipients'
import decisionTarget from '#shared/utils/decision-target'

interface Reply extends ReplyRecipients {
  body: string
}

interface MailActions {
  /**
   * Sends a reply to the latest unread message of the thread, then the server marks
   * the thread's unread messages as read. Rejects when it was not sent, or not
   * surely (`isUncertain`).
   */
  sendReply: (thread: Thread, reply: Reply) => Promise<void>
  /** Marks the thread's unread messages, the ones the user saw, as read. */
  markAsHandled: (thread: Thread) => Promise<void>
  /** Marks the same messages unread again, to undo Mark as handled. */
  markAsUnhandled: (thread: Thread) => Promise<void>
  /** Forwards the latest unread message of the thread with an optional note; see `sendReply`. */
  forward: (thread: Thread, to: Participant, note: string) => Promise<void>
}

async function sendReply(thread: Thread, { body, to, cc }: Reply): Promise<void> {
  const request: ReplyRequest = {
    accountId: thread.accountId,
    ...decisionTarget(thread),
    body,
    to,
    cc,
  }
  await $fetch('/api/mail/reply', { method: 'POST', body: request })
}

async function forward(thread: Thread, to: Participant, note: string): Promise<void> {
  const request: ForwardRequest = {
    accountId: thread.accountId,
    ...decisionTarget(thread),
    to: [to],
    note,
  }
  await $fetch('/api/mail/forward', { method: 'POST', body: request })
}

/** Later messages in the same conversation stay unread and come back as their own decision. */
async function setRead(thread: Thread, read: boolean): Promise<void> {
  const { markAsRead: messageIds } = decisionTarget(thread)
  if (messageIds.length === 0) {
    return
  }
  const body: ReadStateRequest = { accountId: thread.accountId, messageIds, read }
  await $fetch('/api/mail/read', { method: 'POST', body })
}

function markAsHandled(thread: Thread): Promise<void> {
  return setRead(thread, true)
}

function markAsUnhandled(thread: Thread): Promise<void> {
  return setRead(thread, false)
}

// One shared instance, like the mail client it wraps
const mailActions: MailActions = { sendReply, markAsHandled, markAsUnhandled, forward }

/** Mail side effects of the terminal actions. */
function useMailActions(): MailActions {
  return mailActions
}

export default useMailActions
