/** The accounts a user connected at a provider, which the mail and calendar adapters work on. */

import type { Participant } from '#shared/api/inbox'
import type createDatabase from '../db/client'

/**
 * Why a provider call failed: the provider no longer accepts our credentials, the
 * account did not grant a permission the call needs (`consent`), it is not reachable
 * right now, or (`uncertain`) it may have sent the mail but did not confirm it.
 */
export type ProviderErrorKind = 'reconnect' | 'consent' | 'unavailable' | 'uncertain'

/** Why a call on the user's accounts failed: as a provider says, or (`unknownAccount`) the account is not one of the user's. */
export type AccountErrorKind = ProviderErrorKind | 'unknownAccount'

/** An account as adapters see it: its address, and its tokens. */
export interface Connection {
  account: { id: string; address: Participant }
  /** A valid access token; refreshes when needed. `force` refreshes even if the stored one looks valid. */
  accessToken: (options?: { force?: boolean }) => Promise<string>
}

/** A connected account with the adapter of its provider, such as a mailbox or a calendar account. */
export interface ConnectedAccount<Provider> {
  providerId: string
  provider: Provider
  connection: Connection
}

/** Where access tokens of stored accounts come from. Throws a `ProviderError` when there is none. */
export interface TokenSource {
  accessToken: (
    account: { id: string; userId: string },
    options: { force: boolean },
  ) => Promise<string>
}

/** What the accounts module works with: the database, the adapters by provider id, and the tokens. */
export interface AccountsContext<Provider> {
  db: ReturnType<typeof createDatabase>['db']
  /** Adapters by provider id. */
  providers: Readonly<Record<string, Provider>>
  tokens: TokenSource
}
