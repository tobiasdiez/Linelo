import type { ForwardRequest, InboxSyncRequest, ReadStateRequest, ReplyRequest } from '../api/inbox'
import fields from './fields'
import { z } from 'zod'

/** Far more than anyone types into the composer; keeps a single request bounded. */
const MAX_TEXT_LENGTH = 100_000
/** Exchange Online's own limit of recipients per message. */
const MAX_RECIPIENTS = 500

/** The fields of every request that acts on a message (`MessageActionRequest`). */
const messageAction = {
  accountId: fields.nonEmptyString,
  messageId: fields.nonEmptyString,
  markAsRead: fields.messageIds(),
}

/**
 * The body of `POST /api/mail/reply`: a reply with text, someone to reply to, and at
 * most 500 recipients in all.
 */
const replyRequest: z.ZodType<ReplyRequest> = z
  .strictObject({
    ...messageAction,
    body: fields.text(MAX_TEXT_LENGTH, { required: true }),
    to: z.array(fields.participant).min(1).max(MAX_RECIPIENTS),
    cc: z.array(fields.participant).max(MAX_RECIPIENTS),
  })
  .refine(({ to, cc }) => to.length + cc.length <= MAX_RECIPIENTS, {
    path: ['cc'],
    error: `At most ${MAX_RECIPIENTS} recipients in all`,
  })

/** The body of `POST /api/mail/forward`: exactly one recipient, for now. */
const forwardRequest: z.ZodType<ForwardRequest> = z.strictObject({
  ...messageAction,
  to: z.array(fields.participant).length(1),
  note: fields.text(MAX_TEXT_LENGTH),
})

/** The body of `POST /api/mail/read`. */
const readStateRequest: z.ZodType<ReadStateRequest> = z.strictObject({
  accountId: fields.nonEmptyString,
  messageIds: fields.messageIds({ min: 1 }),
  read: z.boolean(),
})

/** The body of `POST /api/inbox/sync`. */
const syncRequest: z.ZodType<InboxSyncRequest> = z.strictObject({ start: z.boolean() })

/** The request bodies of the inbox and mail routes. */
const inboxSchemas = { replyRequest, forwardRequest, readStateRequest, syncRequest }

export default inboxSchemas
