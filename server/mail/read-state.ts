import type { MailContext } from './types'
import type { ReadStateRequest } from '#shared/api/inbox'
import type { Validated } from '#shared/utils/guards'
import accountLookup from '../accounts/account-lookup'
import guards from '#shared/utils/guards'

/** Validates the body of `POST /api/mail/read`. */
function validate(body: unknown): Validated<ReadStateRequest> {
  return guards.validate<ReadStateRequest>(body, {
    accountId: guards.nonEmptyString,
    messageIds: guards.messageIds({ min: 1 }),
    read: guards.boolean,
  })
}

/** Marks the messages read or unread in the mailbox they live in (see `accountLookup.findAccount`). */
async function apply(
  { mailboxes }: MailContext,
  { accountId, messageIds, read }: ReadStateRequest,
): Promise<void> {
  const { provider, connection } = accountLookup.findAccount(mailboxes, accountId)
  await provider.setRead(connection, messageIds, read)
}

const readState = { validate, apply }

export default readState
