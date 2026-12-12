import type { Mailbox } from './types'
import type { ReadStateRequest } from '#shared/api/inbox'
import accountLookup from '../accounts/account-lookup'

/** Marks the messages read or unread in the mailbox they live in (see `accountLookup.findAccount`). */
async function apply(
  mailboxes: readonly Mailbox[],
  { accountId, messageIds, read }: ReadStateRequest,
): Promise<void> {
  const { provider, connection } = accountLookup.findAccount(mailboxes, accountId)
  await provider.setRead(connection, messageIds, read)
}

const readState = { apply }

export default readState
