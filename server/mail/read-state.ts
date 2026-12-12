import type { Mailbox } from './types'
import type { ReadStateRequest } from '#shared/api/inbox'
import mailboxLookup from './mailbox-lookup'

/** Marks the messages read or unread in the mailbox they live in (see `mailboxLookup.findMailbox`). */
async function apply(
  mailboxes: readonly Mailbox[],
  { accountId, messageIds, read }: ReadStateRequest,
): Promise<void> {
  const { provider, connection } = mailboxLookup.findMailbox(mailboxes, accountId)
  await provider.setRead(connection, messageIds, read)
}

const readState = { apply }

export default readState
