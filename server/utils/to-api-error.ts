import type { ApiErrorReason } from '#shared/api/error'
import ProviderError from '../accounts/provider-error'
import RefusalError from '../calendar/refusal-error'
import type { RefusalKind } from '../calendar/refusal-error'
// Imported, not auto-imported, so the route specs run on the h3 that Nitro runs
import { createError } from 'h3'
import httpStatus from '#shared/utils/http-status'

/** What `createError` gets for a failed provider call. */
interface ProviderErrorInput {
  statusCode: number
  statusMessage: string
  /**
   * The client reads `reason` to tell "sign in again" from "session ended"
   * (`app/utils/sign-in-reason.ts`), a missing permission from other refusals
   * (`app/utils/is-consent-error.ts`), and a send that may have gone out from one
   * that surely did not (`app/utils/is-uncertain.ts`).
   */
  data?: { reason: ApiErrorReason }
}

/**
 * The HTTP answer to a failed provider call: 401 with `reason: 'reconnect'` (sign in
 * again), 403 with `reason: 'consent'` (a permission is missing, such as calendar
 * access), 504 with `reason: 'uncertain'` (the provider did not confirm a send, the
 * mail may be out), 404 for an account that is not one of the user's mailboxes, or
 * 503 (nothing happened, try again).
 */
function providerErrorInput(error: ProviderError): ProviderErrorInput {
  switch (error.kind) {
    case 'reconnect': {
      return {
        statusCode: httpStatus.unauthorized,
        statusMessage: 'Sign in again',
        data: { reason: 'reconnect' },
      }
    }
    case 'consent': {
      return {
        statusCode: httpStatus.forbidden,
        statusMessage: 'Permission missing',
        data: { reason: 'consent' },
      }
    }
    case 'uncertain': {
      return {
        statusCode: httpStatus.gatewayTimeout,
        statusMessage: 'Not confirmed by the mailbox',
        data: { reason: 'uncertain' },
      }
    }
    case 'unknownAccount': {
      return { statusCode: httpStatus.notFound, statusMessage: 'No such mail account' }
    }
    case 'unavailable': {
      return { statusCode: httpStatus.serviceUnavailable, statusMessage: 'Provider unavailable' }
    }
    default: {
      // Every kind has its answer above; a new one fails to compile here
      throw new Error(
        `No HTTP answer for provider error kind ${String(error.kind satisfies never)}`,
      )
    }
  }
}

const REFUSALS: Readonly<Record<RefusalKind, number>> = {
  'invalid': httpStatus.badRequest,
  'not-found': httpStatus.notFound,
  'conflict': httpStatus.conflict,
}

/**
 * The error a route throws for what a domain module threw: a `RefusalError` as 400, 404 or
 * 409 with its sentence, a failed provider call (`ProviderError`) as above. Anything else is
 * returned as it is, and answers 500.
 */
function toApiError(error: unknown): Error {
  if (error instanceof RefusalError) {
    return createError({ statusCode: REFUSALS[error.kind], statusMessage: error.message })
  }
  if (error instanceof ProviderError) {
    console.error('A provider call failed', error)
    return createError(providerErrorInput(error))
  }
  return error instanceof Error ? error : new Error('Request failed', { cause: error })
}

export default toApiError
