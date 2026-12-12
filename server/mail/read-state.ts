import type { MailContext } from './types'
import type { ReadStateRequest } from '#shared/api/inbox'
import accountLookup from '../accounts/account-lookup'

/** Marks the messages read or unread in the mailbox they live in (see `accountLookup.findAccount`). */
async function apply(
  { mailboxes }: MailContext,
  { accountId, messageIds, read }: ReadStateRequest,
): Promise<void> {
  const { provider, connection } = accountLookup.findAccount(mailboxes, accountId)
  await provider.setRead(connection, messageIds, read)
}

const readState = { apply }

export default readState
