import type { ForwardRequest, ReplyRequest } from '#shared/api/inbox'
import type { Mailbox } from './types'
import mailboxLookup from './mailbox-lookup'
import schemas from '#shared/utils/schemas'
import { z } from 'zod'

/** Far more than anyone types into the composer; keeps a single request bounded. */
const MAX_TEXT_LENGTH = 100_000
/** Exchange Online's own limit of recipients per message. */
const MAX_RECIPIENTS = 500

/** The fields of every request that acts on a message (`MessageActionRequest`). */
const messageAction = {
  accountId: schemas.nonEmptyString,
  messageId: schemas.nonEmptyString,
  markAsRead: schemas.messageIds(),
}

/**
 * The body of `POST /api/mail/reply`: a reply with text, someone to reply to, and at
 * most 500 recipients in all.
 */
const replyRequest: z.ZodType<ReplyRequest> = z
  .strictObject({
    ...messageAction,
    body: schemas.text(MAX_TEXT_LENGTH, { required: true }),
    to: z.array(schemas.participant).min(1).max(MAX_RECIPIENTS),
    cc: z.array(schemas.participant).max(MAX_RECIPIENTS),
  })
  .refine(({ to, cc }) => to.length + cc.length <= MAX_RECIPIENTS, {
    path: ['cc'],
    error: `At most ${MAX_RECIPIENTS} recipients in all`,
  })

/** The body of `POST /api/mail/forward`: exactly one recipient, for now. */
const forwardRequest: z.ZodType<ForwardRequest> = z.strictObject({
  ...messageAction,
  to: z.array(schemas.participant).length(1),
  note: schemas.text(MAX_TEXT_LENGTH),
})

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
 * messages as read. Rejects with a `MailError` when the reply was not (or not
 * surely) sent, or the account is not one of the user's mailboxes.
 */
async function reply(
  mailboxes: readonly Mailbox[],
  { accountId, markAsRead, ...outgoingReply }: ReplyRequest,
): Promise<void> {
  const mailbox = mailboxLookup.findMailbox(mailboxes, accountId)
  await mailbox.provider.reply(mailbox.connection, outgoingReply)
  await markAsReadQuietly(mailbox, markAsRead)
}

/** Forwards the message, then marks the thread's unread messages as read; see `reply`. */
async function forward(
  mailboxes: readonly Mailbox[],
  { accountId, markAsRead, ...outgoingForward }: ForwardRequest,
): Promise<void> {
  const mailbox = mailboxLookup.findMailbox(mailboxes, accountId)
  await mailbox.provider.forward(mailbox.connection, outgoingForward)
  await markAsReadQuietly(mailbox, markAsRead)
}

const outgoing = { replyRequest, forwardRequest, reply, forward }

export default outgoing
