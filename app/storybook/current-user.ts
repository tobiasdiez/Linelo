import type { SessionUser } from '~/types/session'
import fixtureAccount from '#shared/data/fixture-account'
import mailboxOwner from '#shared/data/mailbox-owner'

/** The signed-in user in stories and tests: the owner of the example mailbox. */
const currentUser: SessionUser = {
  name: mailboxOwner.name,
  email: mailboxOwner.email,
  accounts: [fixtureAccount],
}

export default currentUser
