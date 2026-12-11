import type { Mailbox } from './types'
import type { ReadStateRequest } from '#shared/api/inbox'
import mailboxLookup from './mailbox-lookup'
import schemas from '#shared/utils/schemas'
import { z } from 'zod'

/** The body of `POST /api/mail/read`. */
const request: z.ZodType<ReadStateRequest> = z.strictObject({
  accountId: schemas.nonEmptyString,
  messageIds: schemas.messageIds({ min: 1 }),
  read: z.boolean(),
})

/** Marks the messages read or unread in the mailbox they live in (see `mailboxLookup.findMailbox`). */
async function apply(
  mailboxes: readonly Mailbox[],
  { accountId, messageIds, read }: ReadStateRequest,
): Promise<void> {
  const { provider, connection } = mailboxLookup.findMailbox(mailboxes, accountId)
  await provider.setRead(connection, messageIds, read)
}

const readState = { request, apply }

export default readState
