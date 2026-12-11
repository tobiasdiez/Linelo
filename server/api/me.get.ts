import type { MeResponse } from '#shared/api/me'
import { defineEventHandler } from 'h3'
import inbox from '../mail/inbox'
import toApiError from '../utils/to-api-error'
import useServices from '../utils/api-services'

/**
 * The signed-in user and their mail accounts (no mail is fetched), or
 * `user: null` when signed out, like Better Auth's session endpoint.
 */
export default defineEventHandler(async (event): Promise<MeResponse> => {
  const { userOf, mailboxesOf } = useServices(event)
  const user = await userOf(event.headers)
  if (!user) {
    // JSON has no `undefined`
    // eslint-disable-next-line unicorn/no-null
    return { user: null, accounts: [] }
  }
  try {
    const accounts = inbox.accountsOf(await mailboxesOf(user.id))
    return { user: { name: user.name, email: user.email }, accounts }
  } catch (error) {
    throw toApiError(error)
  }
})
