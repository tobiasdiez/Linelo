import type { ApiRequest, ApiServices } from '#server/utils/define-api-handler'
import defineApiHandler, { described } from '#server/utils/define-api-handler'
import { describe, expect, it, vi } from 'vite-plus/test'
import type { AccountErrorKind } from '#server/accounts/types'
import type { Outcome } from '#server/calendar/types'
import ProviderError from '#server/accounts/provider-error'
import apiServer from '../api-server'
import guards from '#shared/utils/guards'
import httpStatus from '#shared/utils/http-status'

const { errorOf } = apiServer
const NOTE_LENGTH = 20

/** A body of one required field, `note`. */
function validateNote(body: unknown) {
  return guards.validate<{ note: string }>(body, {
    note: guards.text(NOTE_LENGTH, { required: true }),
  })
}

/** What the handlers saw, to check what reached them. */
function recorder() {
  return vi.fn<(request: ApiRequest, value?: unknown) => void>()
}

/** A route of each kind: one that reads the query, one the body, one only the path. */
function setup({ signedIn = true } = {}) {
  const seen = recorder()
  const userOf = vi.fn<ApiServices['userOf']>(async () => (signedIn ? apiServer.mara : undefined))
  const send = apiServer.serve(
    {
      'get /echo': defineApiHandler({
        query: query => described('query', typeof query.word === 'string' ? query : 'Say a word'),
        run: async (request, query) => {
          seen(request, query)
          return { result: 'ok', body: { word: query.word } }
        },
      }),
      'post /notes': defineApiHandler({
        body: validateNote,
        run: async (request, note) => {
          seen(request, note)
          return { result: 'created', body: { id: 'note-1' } }
        },
      }),
      'delete /notes/:id': defineApiHandler({
        run: async request => {
          seen(request)
          return { result: 'done', body: undefined }
        },
      }),
    },
    apiServer.services({ userOf }),
  )
  return { send, seen, userOf }
}

/** A route that answers whatever `run` does. */
function answering(run: () => Promise<Outcome>) {
  return apiServer.serve(
    { 'get /answer': defineApiHandler({ run: async () => run() }) },
    apiServer.services(),
  )
}

const json = { method: 'POST', body: { note: 'Hello' } } as const

describe('api handlers', () => {
  it('answers 200, 201 and 204 with the body of the result', async () => {
    expect.hasAssertions()
    const { send } = setup()

    const answers = await Promise.all([
      send('/echo?word=calm'),
      send('/notes', json),
      send('/notes/note-1', { method: 'DELETE' }),
    ])

    expect(answers).toStrictEqual([
      { status: 200, body: { word: 'calm' } },
      { status: 201, body: { id: 'note-1' } },
      { status: 204, body: undefined },
    ])
  })

  it('runs the handler with the user, the path and what it parsed', async () => {
    expect.hasAssertions()
    const { send, seen } = setup()

    await send('/notes', json)
    await send('/notes/note-1', { method: 'DELETE' })

    expect(
      seen.mock.calls.map(([request, value]) => [request.user, request.params, value]),
    ).toStrictEqual([
      [apiServer.mara, {}, { note: 'Hello' }],
      [apiServer.mara, { id: 'note-1' }, undefined],
    ])
  })

  it('answers 401 when signed out, before reading anything', async () => {
    expect.hasAssertions()
    const { send, seen } = setup({ signedIn: false })

    const answers = await Promise.all([
      send('/echo'),
      // Broken JSON would be a 400, but only for someone signed in
      send('/notes', { method: 'POST', raw: '{"note":' }),
      send('/notes/note-1', { method: 'DELETE' }),
    ])

    const signedOut = { status: 401, statusMessage: 'Not signed in' }
    expect(answers.map(answer => errorOf(answer))).toStrictEqual([signedOut, signedOut, signedOut])
    expect(seen).not.toHaveBeenCalled()
  })

  it('answers what the handler says when signed out, if it says anything', async () => {
    expect.hasAssertions()
    const send = apiServer.serve(
      {
        'get /me': defineApiHandler({
          signedOut: () => ({ signedIn: false }),
          run: async () => ({ result: 'ok', body: { signedIn: true } }),
        }),
      },
      apiServer.services({ userOf: async () => undefined }),
    )

    await expect(send('/me')).resolves.toStrictEqual({ status: 200, body: { signedIn: false } })
  })

  it('refuses a body that is not JSON of a known size from Linelo, before asking who sent it', async () => {
    expect.hasAssertions()
    const { send, userOf } = setup()

    const answers = await Promise.all([
      send('/notes', { ...json, headers: { 'Sec-Fetch-Site': 'cross-site' } }),
      send('/notes', { ...json, headers: { 'Content-Type': 'text/plain' } }),
    ])

    expect(answers.map(answer => errorOf(answer))).toStrictEqual([
      { status: 403, statusMessage: 'Cross-site request' },
      { status: 415, statusMessage: 'Expected JSON' },
    ])
    expect(userOf).not.toHaveBeenCalled()
  })

  it('answers 400 with the field that does not fit, and why when the parser says', async () => {
    expect.hasAssertions()
    const { send, seen } = setup()

    const answers = await Promise.all([
      send('/notes', { method: 'POST', raw: '{"note":' }),
      send('/notes', { method: 'POST', raw: '{"__proto__":{"note":"Hello"}}' }),
      send('/notes', { method: 'POST', body: { note: '' } }),
      send('/echo'),
    ])

    expect(answers.map(answer => errorOf(answer))).toStrictEqual([
      { status: 400, statusMessage: 'Invalid request', data: { field: 'request' } },
      { status: 400, statusMessage: 'Invalid request', data: { field: 'request' } },
      { status: 400, statusMessage: 'Invalid request', data: { field: 'note' } },
      { status: 400, statusMessage: 'Say a word', data: { field: 'query' } },
    ])
    expect(seen).not.toHaveBeenCalled()
  })

  it.each([
    ['invalid', httpStatus.badRequest],
    ['not-found', httpStatus.notFound],
    ['conflict', httpStatus.conflict],
  ] as const)('answers a refusal as %s with its message', async (refusal, status) => {
    expect.hasAssertions()
    const send = answering(async () => ({ refusal, message: 'Not like this' }))

    expect(errorOf(await send('/answer'))).toStrictEqual({ status, statusMessage: 'Not like this' })
  })

  it.each<[AccountErrorKind, ReturnType<typeof errorOf>]>([
    ['reconnect', { status: 401, statusMessage: 'Sign in again', data: { reason: 'reconnect' } }],
    ['consent', { status: 403, statusMessage: 'Permission missing', data: { reason: 'consent' } }],
    ['unknownAccount', { status: 404, statusMessage: 'No such mail account' }],
    ['unavailable', { status: 503, statusMessage: 'Provider unavailable' }],
    [
      'uncertain',
      { status: 504, statusMessage: 'Not confirmed by the mailbox', data: { reason: 'uncertain' } },
    ],
  ])('answers a failed provider call (%s) as the app reads it', async (kind, expected) => {
    expect.hasAssertions()
    vi.spyOn(console, 'error').mockReturnValue()
    const send = answering(() => Promise.reject(new ProviderError(kind, 'Failed')))

    expect(errorOf(await send('/answer'))).toStrictEqual(expected)
  })

  it('lets other failures through as server errors', async () => {
    expect.hasAssertions()
    const send = answering(() => Promise.reject(new Error('Bug')))

    const { status } = await send('/answer')

    expect(status).toBe(httpStatus.internalServerError)
  })
})
