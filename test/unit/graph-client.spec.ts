import type { GraphCollection, GraphRefusal, SdkEvent, SdkMessage } from '#server/microsoft/types'
import {
  createEventFromDiscriminatorValue,
  createMessageCollectionResponseFromDiscriminatorValue,
  createMessageFromDiscriminatorValue,
  serializePatternedRecurrence,
} from '@microsoft/msgraph-sdk/models/index.js'
import { describe, expect, it, vi } from 'vite-plus/test'
import ProviderError from '#server/accounts/provider-error'
import fakeGraphs from './fake-graph'
import graphClient from '#server/microsoft/graph-client'
import httpStatus from '#shared/utils/http-status'
import mailFakes from './mail-fakes'

const GRAPH = fakeGraphs.url
/** Graph's limit of requests per JSON batch. */
const BATCH_SIZE = 20
const { connection } = mailFakes
const { withSession } = graphClient

/** A collection of messages, for the client's paging. */
const MESSAGES: GraphCollection<SdkMessage, string> = {
  page: createMessageCollectionResponseFromDiscriminatorValue,
  headers: graphClient.prefer('IdType="ImmutableId"'),
  parse: message => message.id ?? undefined,
}

function urlOf(input: Parameters<typeof globalThis.fetch>[0]): URL {
  return new URL(input instanceof Request ? input.url : input)
}

/** The headers of a call to `fetch`. */
function headersOf(init: RequestInit | undefined): Headers {
  return new Headers(init?.headers)
}

/** A `fetch` for the SDK that answers each call with the next of these, the last one again and again. */
function answering(...answers: (() => Response)[]) {
  return fakeGraphs.useFetch(
    vi.fn<typeof globalThis.fetch>(async () => {
      const answer = answers.length > 1 ? answers.shift() : answers[0]
      return answer ? answer() : fakeGraphs.respond({ status: httpStatus.ok, body: {} })
    }),
  )
}

function status(code: number, body?: unknown): () => Response {
  return () => fakeGraphs.respond({ status: code, body })
}

/** What `call` throws, `undefined` when it does not. */
function thrownBy(call: () => unknown): unknown {
  try {
    call()
  } catch (error) {
    return error
  }
  return undefined
}

/** The id of the message a request names (`/me/messages/{id}`). */
function messageIdOf(url: URL): string | undefined {
  return url.pathname.split('/').at(-1)
}

/** Graph's 404 for an item, with its JSON error and its id of the request. */
function notFound(): Response {
  return Response.json(
    { error: { code: 'ErrorItemNotFound', message: 'Not found' } },
    { status: httpStatus.notFound, headers: { 'request-id': 'request-7' } },
  )
}

describe('graph client', () => {
  it("calls Graph through the SDK with the connection's token", async () => {
    expect.hasAssertions()

    const fetch = answering(status(httpStatus.ok, { id: 'message-1', subject: 'Vendor review' }))

    const message = await withSession(connection(), session =>
      session.api.me.messages.byMessageId('message-1').get(),
    )

    expect(message).toMatchObject({ id: 'message-1', subject: 'Vendor review' })

    const [input, init] = fetch.mock.calls[0] ?? []

    expect(input && urlOf(input).href).toBe(`${GRAPH}/me/messages/message-1`)
    expect(headersOf(init).get('Authorization')).toBe('Bearer stored-token')
  })

  it('sends a header of several preferences as one value', async () => {
    expect.hasAssertions()

    const fetch = answering(status(httpStatus.ok, { value: [] }))

    await withSession(connection(), session =>
      session.api.me.messages.get({
        headers: graphClient.prefer('IdType="ImmutableId"', 'outlook.body-content-type="text"'),
      }),
    )

    expect(headersOf(fetch.mock.calls[0]?.[1]).get('Prefer')).toBe(
      'IdType="ImmutableId", outlook.body-content-type="text"',
    )
  })

  it('collects entries across pages up to the limit, and says whether Graph has more', async () => {
    expect.hasAssertions()

    const fetch = fakeGraphs.useFetch(
      vi.fn<typeof globalThis.fetch>(async input => {
        const page = Number(urlOf(input).searchParams.get('page') ?? 0)
        return Response.json({
          value: [{ id: `message-${page}` }, { subject: 'No id, skipped' }],
          ...(page < 2 ? { '@odata.nextLink': `${GRAPH}/me/messages?page=${page + 1}` } : {}),
        })
      }),
    )

    const [some, all] = await Promise.all(
      [2, Number.POSITIVE_INFINITY].map(limit =>
        withSession(connection(), async session => {
          const first = await session.api.me.messages.get()
          return session.collect(first, { limit, collection: MESSAGES })
        }),
      ),
    )

    expect(some).toStrictEqual({ entries: ['message-0', 'message-1'], more: true })
    expect(all).toStrictEqual({ entries: ['message-0', 'message-1', 'message-2'], more: false })
    // Each next page asks for what the collection prefers
    expect(
      fetch.mock.calls
        .filter(([input]) => urlOf(input).searchParams.has('page'))
        .map(([, init]) => headersOf(init).get('Prefer')),
    ).toContain('IdType="ImmutableId"')
  })

  it('does not send the token to a host other than Graph', async () => {
    expect.hasAssertions()

    const fetch = fakeGraphs.useFetch(
      vi.fn<typeof globalThis.fetch>(async input =>
        urlOf(input).host === 'graph.microsoft.com'
          ? Response.json({ 'value': [], '@odata.nextLink': 'https://example.org/stolen' })
          : Response.json({ value: [{ id: 'elsewhere' }] }),
      ),
    )

    await withSession(connection(), async session => {
      const first = await session.api.me.messages.get()
      return session.collect(first, { limit: 1, collection: MESSAGES })
    })

    expect(
      fetch.mock.calls.map(([input, init]) => [
        urlOf(input).host,
        headersOf(init).has('Authorization'),
      ]),
    ).toStrictEqual([
      ['graph.microsoft.com', true],
      ['example.org', false],
    ])
  })

  it('tries a throttled call again as Graph says, and a send only when Graph did not process it', async () => {
    expect.hasAssertions()

    function reply(): Promise<void> {
      return withSession(connection(), session =>
        session.api.me.messages
          .byMessageId('message-1')
          .reply.post({ comment: 'Thanks' }, { options: graphClient.retryOnlyUnprocessed }),
      )
    }

    const throttled = answering(status(httpStatus.tooManyRequests), status(httpStatus.ok, {}))
    await withSession(connection(), session => session.api.me.messages.get())
    const busy = answering(status(httpStatus.serviceUnavailable), status(httpStatus.accepted))
    await reply()
    const timedOut = answering(status(httpStatus.gatewayTimeout), status(httpStatus.accepted))

    await expect(reply()).rejects.toMatchObject({ kind: 'unavailable' })

    expect([throttled, busy, timedOut].map(fetch => fetch.mock.calls.length)).toStrictEqual([
      2, 2, 1,
    ])
  })

  it('reports what Graph said, as unavailable unless the caller makes something else of it', async () => {
    expect.hasAssertions()

    answering(notFound)
    const failure = vi.fn<(refusal: GraphRefusal) => Error>(
      () => new ProviderError('consent', 'Missing permission'),
    )
    function read(options?: { failure: typeof failure }) {
      return withSession(
        connection(),
        session => session.api.me.messages.byMessageId('message-1').get(),
        options,
      )
    }

    await expect(read()).rejects.toMatchObject({
      kind: 'unavailable',
      message:
        'Microsoft Graph failed with 404 ErrorItemNotFound: Not found (request-id request-7)',
    })
    await expect(read({ failure })).rejects.toMatchObject({ kind: 'consent' })
    expect(failure).toHaveBeenCalledWith({
      status: httpStatus.notFound,
      code: 'ErrorItemNotFound',
      message: 'Not found',
      requestId: 'request-7',
    })
  })

  it('reports no status when no answer came, or one the SDK cannot read', async () => {
    expect.hasAssertions()

    const statuses: (number | undefined)[] = []
    function failure(refusal: GraphRefusal): Error {
      statuses.push(refusal.status)
      return new ProviderError('uncertain', 'Not confirmed')
    }
    const answers = [
      vi.fn<typeof globalThis.fetch>().mockRejectedValue(new TypeError('fetch failed')),
      vi.fn<typeof globalThis.fetch>(
        async () =>
          new Response('<html>Bad gateway</html>', {
            status: httpStatus.badGateway,
            headers: { 'Content-Type': 'text/html' },
          }),
      ),
    ]

    for (const fetch of answers) {
      fakeGraphs.useFetch(fetch)

      // eslint-disable-next-line eslint/no-await-in-loop
      await expect(
        withSession(connection(), session => session.api.me.messages.get(), { failure }),
      ).rejects.toMatchObject({ kind: 'uncertain' })
    }

    expect(statuses).toStrictEqual([undefined, undefined])
  })

  it('refreshes a refused token once, then asks to sign in again', async () => {
    expect.hasAssertions()

    const fetch = answering(
      status(httpStatus.unauthorized, { error: { code: 'InvalidAuthenticationToken' } }),
    )

    await expect(
      withSession(connection(), session => session.api.me.messages.get()),
    ).rejects.toMatchObject({ kind: 'reconnect' })
    expect(fetch.mock.calls.map(([, init]) => headersOf(init).get('Authorization'))).toStrictEqual([
      'Bearer stored-token',
      'Bearer refreshed-token',
    ])
  })

  it('sends requests in JSON batches of 20, each with its headers and body, and answers them in order', async () => {
    expect.hasAssertions()

    const graph = fakeGraphs.graph(request => ({
      status: httpStatus.ok,
      body: { id: messageIdOf(request.url), isRead: true },
    }))
    const ids = Array.from({ length: BATCH_SIZE + 1 }, (_, index) => `message-${index}`)

    const read = await withSession(connection(), async session => {
      const answers = await session.batch(
        ids.map(id =>
          session.api.me.messages
            .byMessageId(id)
            .toPatchRequestInformation({ isRead: true }, { headers: MESSAGES.headers }),
        ),
      )
      return answers.map(answer => answer.read<SdkMessage>(createMessageFromDiscriminatorValue))
    })

    expect(read.map(message => message?.id)).toStrictEqual(ids)
    expect(graph.batches.map(batch => batch.length)).toStrictEqual([BATCH_SIZE, 1])
    expect(graph.calls[0]).toMatchObject({
      method: 'PATCH',
      url: new URL(`${GRAPH}/me/messages/message-0`),
      headers: {
        'Authorization': 'Bearer stored-token',
        'Content-Type': 'application/json',
        'Prefer': 'IdType="ImmutableId"',
      },
      body: { isRead: true },
    })
  })

  it('reads a refusal inside a batch as the SDK reads one of a call on its own', async () => {
    expect.hasAssertions()

    fakeGraphs.graph(request =>
      messageIdOf(request.url) === 'gone'
        ? {
            status: httpStatus.notFound,
            body: { error: { code: 'ErrorItemNotFound', message: 'Not found' } },
          }
        : { status: httpStatus.ok, body: { id: messageIdOf(request.url) } },
    )
    function read(...ids: string[]) {
      return withSession(connection(), async session => {
        const answers = await session.batch(
          ids.map(id => session.api.me.messages.byMessageId(id).toGetRequestInformation()),
        )
        return answers.map(answer => ({
          status: answer.status,
          refused: graphClient.statusOf(
            thrownBy(() => answer.read<SdkMessage>(createMessageFromDiscriminatorValue)),
          ),
        }))
      })
    }

    await expect(read('message-1', 'gone')).resolves.toStrictEqual([
      { status: httpStatus.ok, refused: undefined },
      { status: httpStatus.notFound, refused: httpStatus.notFound },
    ])
    await expect(
      withSession(connection(), async session => {
        const [answer] = await session.batch([
          session.api.me.messages.byMessageId('gone').toGetRequestInformation(),
        ])
        return answer?.read<SdkMessage>(createMessageFromDiscriminatorValue)
      }),
    ).rejects.toMatchObject({
      kind: 'unavailable',
      message: 'Microsoft Graph failed with 404 ErrorItemNotFound: Not found (request-id unknown)',
    })
  })

  it('tries a throttled batch again as a whole, but not a request Graph refused inside it', async () => {
    expect.hasAssertions()

    const fetch = answering(status(httpStatus.tooManyRequests), () =>
      fakeGraphs.batchAnswer([{ id: '0' }], () => ({ status: httpStatus.serviceUnavailable })),
    )

    const answers = await withSession(connection(), session =>
      session.batch([session.api.me.messages.toGetRequestInformation()]),
    )

    expect([fetch.mock.calls.length, answers.map(answer => answer.status)]).toStrictEqual([
      2,
      [httpStatus.serviceUnavailable],
    ])
  })

  it('refreshes a token that Graph refused inside a batch, and sends the batch again', async () => {
    expect.hasAssertions()

    const graph = fakeGraphs.graph(request =>
      request.headers.Authorization === 'Bearer stored-token'
        ? { status: httpStatus.unauthorized }
        : { status: httpStatus.ok, body: { id: 'message-1' } },
    )

    const message = await withSession(connection(), async session => {
      const [answer] = await session.batch([
        session.api.me.messages.byMessageId('message-1').toGetRequestInformation(),
      ])
      return answer?.read<SdkMessage>(createMessageFromDiscriminatorValue)
    })

    expect(message?.id).toBe('message-1')
    expect(graph.calls.map(call => call.headers.Authorization)).toStrictEqual([
      'Bearer stored-token',
      'Bearer refreshed-token',
    ])
  })

  it('collects several collections, their first pages in one batch', async () => {
    expect.hasAssertions()

    const graph = fakeGraphs.graph(request => {
      const folder = /mailFolders\/(?<folder>\w+)/.exec(request.url.pathname)?.groups?.folder
      return request.url.searchParams.has('page')
        ? { status: httpStatus.ok, body: { value: [{ id: `${folder}-2` }] } }
        : {
            status: httpStatus.ok,
            body: {
              'value': [{ id: `${folder}-1` }],
              '@odata.nextLink': `${GRAPH}/me/mailFolders/${folder}/messages?page=2`,
            },
          }
    })

    const collected = await withSession(connection(), session =>
      session.collectEach(
        ['inbox', 'archive'].map(folder => ({
          folder,
          request: session.api.me.mailFolders
            .byMailFolderId(folder)
            .messages.toGetRequestInformation({ headers: MESSAGES.headers }),
        })),
        { limit: 2, collection: MESSAGES },
      ),
    )

    expect(collected.map(({ folder, entries, more }) => ({ folder, entries, more }))).toStrictEqual(
      [
        { folder: 'inbox', entries: ['inbox-1', 'inbox-2'], more: false },
        { folder: 'archive', entries: ['archive-1', 'archive-2'], more: false },
      ],
    )
    expect(graph.batches.map(batch => batch.length)).toStrictEqual([2])
  })

  it("reads the SDK's models from Graph's JSON, and writes them back as Graph's JSON", () => {
    const recurrence = {
      pattern: { type: 'weekly', interval: 1, daysOfWeek: ['thursday'] },
      range: { type: 'noEnd', startDate: '2023-03-02', recurrenceTimeZone: 'UTC' },
    }

    const event = graphClient.fromJson<SdkEvent>(
      { id: 'series-club', recurrence },
      createEventFromDiscriminatorValue,
    )

    expect(event.recurrence?.range?.startDate?.toString()).toBe('2023-03-02')
    expect(
      event.recurrence && graphClient.toJson(event.recurrence, serializePatternedRecurrence),
    ).toStrictEqual(recurrence)
  })
})
