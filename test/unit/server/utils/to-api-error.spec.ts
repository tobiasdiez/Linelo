import { describe, expect, it, vi } from 'vite-plus/test'
import ProviderError from '#server/accounts/provider-error'
import RefusalError from '#server/calendar/refusal-error'
import httpStatus from '#shared/utils/http-status'
import isConsentError from '~/utils/is-consent-error'
import { isError } from 'h3'
import isUncertain from '~/utils/is-uncertain'
import signInReason from '~/utils/sign-in-reason'
import toApiError from '#server/utils/to-api-error'

/** The error a route throws for this one, as `createError` got it: status, message and `data`. */
function apiErrorOf(error: unknown) {
  // A failed provider call is logged
  vi.spyOn(console, 'error').mockReturnValue()
  const thrown = toApiError(error)
  if (!isError(thrown)) {
    throw new Error('Not an HTTP error', { cause: thrown })
  }
  const { statusCode, statusMessage = '', data } = thrown
  return { statusCode, statusMessage, ...(data === undefined ? {} : { data }) }
}

/**
 * The error `$fetch` raises in the app for such an answer: Nitro sends the error
 * as JSON (`{ url, statusCode, statusMessage, message, data }`), and ofetch puts
 * that body under `data`.
 */
function asReceived(error: ReturnType<typeof apiErrorOf>) {
  const body = { url: '/api/inbox', ...error, message: error.statusMessage }
  return { statusCode: error.statusCode, data: body }
}

/** How the app reads a failed call. */
function readByApp(error: unknown) {
  return {
    signIn: signInReason(error),
    consent: isConsentError(error),
    uncertain: isUncertain(error),
  }
}

describe('provider errors over HTTP', () => {
  it('asks the user to sign in again when the mailbox access is gone', () => {
    const error = apiErrorOf(new ProviderError('reconnect', 'grant revoked'))

    expect(error).toStrictEqual({
      statusCode: 401,
      statusMessage: 'Sign in again',
      data: { reason: 'reconnect' },
    })
    expect(readByApp(asReceived(error))).toStrictEqual({
      signIn: 'reconnect',
      consent: false,
      uncertain: false,
    })
  })

  it('reports an unavailable provider as 503, which keeps the user where they are', () => {
    const error = apiErrorOf(new ProviderError('unavailable', 'Graph is down'))

    expect(error).toStrictEqual({ statusCode: 503, statusMessage: 'Provider unavailable' })
    expect(readByApp(asReceived(error))).toStrictEqual({
      signIn: undefined,
      consent: false,
      uncertain: false,
    })
  })

  it('reports a missing permission as 403, so the page can ask for it', () => {
    const error = apiErrorOf(new ProviderError('consent', 'Calendars.ReadWrite missing'))

    expect(error).toStrictEqual({
      statusCode: 403,
      statusMessage: 'Permission missing',
      data: { reason: 'consent' },
    })
    expect(readByApp(asReceived(error))).toStrictEqual({
      signIn: undefined,
      consent: true,
      uncertain: false,
    })
  })

  it('reports a send the mailbox did not confirm as 504, so the app warns before sending again', () => {
    const error = apiErrorOf(new ProviderError('uncertain', 'Graph timed out'))

    expect(error).toStrictEqual({
      statusCode: 504,
      statusMessage: 'Not confirmed by the mailbox',
      data: { reason: 'uncertain' },
    })
    expect(readByApp(asReceived(error))).toStrictEqual({
      signIn: undefined,
      consent: false,
      uncertain: true,
    })
  })

  it('reports an account that is not one of the user’s mailboxes as 404', () => {
    expect(apiErrorOf(new ProviderError('unknownAccount', 'not hers'))).toStrictEqual({
      statusCode: 404,
      statusMessage: 'No such mail account',
    })
  })

  it.each([
    [
      'a 504 of a proxy with an HTML body',
      { statusCode: 504, data: '<html>Gateway Timeout</html>' },
    ],
    ['a plain 502', { statusCode: 502 }],
    ["Cloudflare's 524", { statusCode: 524, data: undefined }],
  ])('counts %s as unconfirmed, whatever it says', (_, error) => {
    expect({ uncertain: isUncertain(error) }).toStrictEqual({ uncertain: true })
  })

  it('counts nothing else as unconfirmed', () => {
    expect(
      [
        { statusCode: 500 },
        { statusCode: 503 },
        { statusCode: 401, data: { data: { reason: 'reconnect' } } },
        { statusCode: 403, data: { data: { reason: 'consent' } } },
        new Error('offline'),
        undefined,
      ].map(error => isUncertain(error)),
    ).toStrictEqual([false, false, false, false, false, false])
  })

  it('reads a plain 401 as an ended session, and so a reason it does not know', () => {
    expect(
      signInReason({
        statusCode: 401,
        data: { statusCode: 401, statusMessage: 'Not signed in' },
      }),
    ).toBe('expired')
    expect(signInReason({ statusCode: 401, data: { data: { reason: 'tired' } } })).toBe('expired')
  })
})

describe('refusals and other errors over HTTP', () => {
  it.each([
    ['invalid', httpStatus.badRequest],
    ['not-found', httpStatus.notFound],
    ['conflict', httpStatus.conflict],
  ] as const)('answers a refusal as %s with its sentence', (kind, statusCode) => {
    expect(apiErrorOf(new RefusalError(kind, 'Not like this'))).toStrictEqual({
      statusCode,
      statusMessage: 'Not like this',
    })
  })

  it('lets anything else through, as an error', () => {
    const bug = new Error('Bug')

    expect([toApiError(bug), toApiError('thrown text')]).toStrictEqual([
      bug,
      new Error('Request failed', { cause: 'thrown text' }),
    ])
  })
})
