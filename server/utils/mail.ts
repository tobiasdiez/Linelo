import type { Mailbox } from '../mail/types'
import auth from './auth'
import connections from '../mail/connections'
import createTokenSource from '../auth/token-source'
import db from './db'
import mailProviders from '../mail/providers'

const tokens = createTokenSource(auth)

/** The signed-in user's mail accounts, ready to be asked for mail. */
function mailboxesOf(userId: string): Promise<Mailbox[]> {
  return connections.loadMailboxes({ db, providers: mailProviders, tokens }, userId)
}

const mail = { mailboxesOf }

export default mail
