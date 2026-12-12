import type { MailContext } from '../mail/types'
import auth from './auth'
import connections from '../accounts/connections'
import createTokenSource from '../accounts/token-source'
import db from './db'
import mailProviders from '../mail/providers'

const tokens = createTokenSource(auth)

/** The mail context of the user's request: their mail accounts, ready to be asked for mail. */
async function contextOf(userId: string): Promise<MailContext> {
  const mailboxes = await connections.loadMailboxes(
    { db, providers: mailProviders, tokens },
    userId,
  )
  return { mailboxes }
}

const mail = { contextOf }

export default mail
