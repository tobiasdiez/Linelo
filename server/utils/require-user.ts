import type { ApiUser } from './api-services'
import type { H3Event } from 'h3'
// Imported, not auto-imported, so the route specs run on the h3 that Nitro runs
import { createError } from 'h3'
import httpStatus from '#shared/utils/http-status'
import useServices from './api-services'

/** The signed-in user of the request; 401 when nobody is signed in. */
async function requireUser(event: H3Event): Promise<ApiUser> {
  const user = await useServices(event).userOf(event.headers)
  if (!user) {
    throw createError({ statusCode: httpStatus.unauthorized, statusMessage: 'Not signed in' })
  }
  return user
}

export default requireUser
