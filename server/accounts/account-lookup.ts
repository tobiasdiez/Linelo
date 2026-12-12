import type { ConnectedAccount } from './types'
import ProviderError from './provider-error'

/**
 * The user's accounts, when there is at least one. A user without any mailbox
 * (signed in, but mail access not granted, or granted before Linelo needed more)
 * has to sign in again rather than see an empty inbox or a dead end.
 */
function requireAccounts<Account extends ConnectedAccount<unknown>>(
  accounts: readonly Account[],
): readonly Account[] {
  if (accounts.length === 0) {
    throw new ProviderError('reconnect', 'No mail account is connected')
  }
  return accounts
}

/** The user's account with this id; throws `unknownAccount` when it is not one of them. */
function findAccount<Account extends ConnectedAccount<unknown>>(
  accounts: readonly Account[],
  accountId: string,
): Account {
  const account = requireAccounts(accounts).find(
    ({ connection }) => connection.account.id === accountId,
  )
  if (!account) {
    throw new ProviderError('unknownAccount', "The account is not one of the user's mailboxes")
  }
  return account
}

const accountLookup = { requireAccounts, findAccount }

export default accountLookup
