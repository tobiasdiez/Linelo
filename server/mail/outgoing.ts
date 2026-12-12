import type { ForwardRequest, ReplyRequest } from '#shared/api/inbox'
import type { MailContext, Mailbox } from './types'
import accountLookup from '../accounts/account-lookup'

/**
 * Best effort: the mail is out, so a failure here is logged and not reported.
 * A visible failure would invite sending again; the thread comes back unread on
 * the next refresh instead, with the user's answer in it.
 */
async function markAsReadQuietly(
  { provider, connection }: Mailbox,
  messageIds: readonly string[],
): Promise<void> {
  if (messageIds.length === 0) {
    return
  }
  try {
    await provider.setRead(connection, messageIds, true)
  } catch (error) {
    console.error('Marking the thread as read after sending failed', error)
  }
}

/**
 * Sends the reply from the mailbox of the account, then marks the thread's unread
 * messages as read. Rejects with a `ProviderError` when the reply was not (or not
 * surely) sent, or the account is not one of the user's mailboxes.
 */
async function reply(
  { mailboxes }: MailContext,
  { accountId, markAsRead, ...outgoingReply }: ReplyRequest,
): Promise<void> {
  const mailbox = accountLookup.findAccount(mailboxes, accountId)
  await mailbox.provider.reply(mailbox.connection, outgoingReply)
  await markAsReadQuietly(mailbox, markAsRead)
}

/** Forwards the message, then marks the thread's unread messages as read; see `reply`. */
async function forward(
  { mailboxes }: MailContext,
  { accountId, markAsRead, ...outgoingForward }: ForwardRequest,
): Promise<void> {
  const mailbox = accountLookup.findAccount(mailboxes, accountId)
  await mailbox.provider.forward(mailbox.connection, outgoingForward)
  await markAsReadQuietly(mailbox, markAsRead)
}

const outgoing = { reply, forward }

export default outgoing
