import type { ConnectedAccount, Connection, TokenSource } from './types'
import { accounts, users } from '../db/schema'
import { asc, eq } from 'drizzle-orm'
import type createDatabase from '../db/client'
import scopes from './scopes'

interface Dependencies<Provider> {
  db: ReturnType<typeof createDatabase>['db']
  /** Adapters by provider id. */
  providers: Readonly<Record<string, Provider>>
  tokens: TokenSource
}

interface AccountRow {
  id: string
  providerId: string
  scope: string | null
  mailboxAddress: string | null
  mailboxName: string | null
  userEmail: string
  userName: string
}

/** The user's provider accounts, oldest first. */
function accountRows(
  db: ReturnType<typeof createDatabase>['db'],
  userId: string,
): Promise<AccountRow[]> {
  return db
    .select({
      id: accounts.id,
      providerId: accounts.providerId,
      scope: accounts.scope,
      mailboxAddress: accounts.mailboxAddress,
      mailboxName: accounts.mailboxName,
      userEmail: users.email,
      userName: users.displayName,
    })
    .from(accounts)
    .innerJoin(users, eq(users.id, accounts.userId))
    .where(eq(accounts.userId, userId))
    .orderBy(asc(accounts.createdAt))
}

/** The account as adapters see it: its address, and its tokens. */
function connectionOf(row: AccountRow, userId: string, tokens: TokenSource): Connection {
  const address = {
    name: row.mailboxName ?? row.userName,
    email: row.mailboxAddress ?? row.userEmail,
  }
  const account = { id: row.id, userId }
  return {
    account: { id: row.id, address },
    accessToken: ({ force = false } = {}) => tokens.accessToken(account, { force }),
  }
}

/**
 * The user's mail accounts: accounts whose provider has a mail adapter and whose
 * granted scopes include mail access (an account used only to sign in is not a mailbox).
 */
async function loadMailboxes<Provider extends { mailScopes: readonly string[] }>(
  { db, providers, tokens }: Dependencies<Provider>,
  userId: string,
): Promise<ConnectedAccount<Provider>[]> {
  const rows = await accountRows(db, userId)
  return rows.flatMap(row => {
    const provider = providers[row.providerId]
    if (!provider || !scopes.includes(scopes.granted(row.scope), provider.mailScopes)) {
      return []
    }
    return [{ providerId: row.providerId, provider, connection: connectionOf(row, userId, tokens) }]
  })
}

/**
 * The user's calendar accounts: accounts whose provider has a calendar adapter. The stored
 * scopes are not checked: they go stale when an existing account consents to calendar
 * access later (Better Auth only rewrites them when linking), so Graph decides, with a 403.
 */
async function loadCalendarAccounts<Provider>(
  { db, providers, tokens }: Dependencies<Provider>,
  userId: string,
): Promise<ConnectedAccount<Provider>[]> {
  const rows = await accountRows(db, userId)
  return rows.flatMap(row => {
    const provider = providers[row.providerId]
    return provider
      ? [{ providerId: row.providerId, provider, connection: connectionOf(row, userId, tokens) }]
      : []
  })
}

const connections = { loadMailboxes, loadCalendarAccounts }

export default connections
