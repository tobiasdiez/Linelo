import type { MeResponse } from '#shared/api/me'
import defineApiHandler from '../utils/define-api-handler'
import inbox from '../mail/inbox'

/**
 * The signed-in user and their mail accounts (no mail is fetched), or
 * `user: null` when signed out, like Better Auth's session endpoint.
 */
export default defineApiHandler({
  // JSON has no `undefined`
  // eslint-disable-next-line unicorn/no-null
  signedOut: (): MeResponse => ({ user: null, accounts: [] }),
  run: async ({ user: { id, name, email }, services }) => ({
    result: 'ok',
    body: { user: { name, email }, accounts: inbox.accountsOf(await services.mailboxesOf(id)) },
  }),
})
