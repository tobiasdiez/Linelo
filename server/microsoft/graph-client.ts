import {
  BatchRequestContentCollection,
  GraphAzureIdentityAuthenticationProvider,
  PageIterator,
} from '@microsoft/msgraph-sdk-core'
import type {
  Collected,
  GraphAnswer,
  GraphCollection,
  GraphPage,
  GraphRefusal,
  GraphSession,
  SdkFactory,
  SdkModel,
  SdkODataError,
  SdkRequest,
  SdkSerializer,
} from './types'
import {
  InMemoryBackingStoreFactory,
  ParseNodeFactoryRegistry,
  Headers as RequestHeaders,
  SerializationWriterFactoryRegistry,
} from '@microsoft/kiota-abstractions'
import {
  JsonParseNodeFactory,
  JsonSerializationWriterFactory,
} from '@microsoft/kiota-serialization-json'
import type { Connection } from '../accounts/types'
import { GraphRequestAdapter } from '@microsoft/msgraph-sdk'
import ProviderError from '../accounts/provider-error'
import { RetryHandlerOptions } from '@microsoft/kiota-http-fetchlibrary'
import { createODataErrorFromDiscriminatorValue } from '@microsoft/msgraph-sdk/models/oDataErrors/index.js'
import { createUsersServiceClient } from '@microsoft/msgraph-sdk-users'
import httpStatus from '#shared/utils/http-status'
import isRecord from '#shared/utils/is-record'
import providerAuth from '../accounts/provider-auth'

/*
 * Microsoft Graph through its SDK, for the mail and calendar adapters. The SDK retries
 * throttled calls (429, 503, 504) as Graph's `Retry-After` says; a batch as a whole, not
 * the requests in it. Its batches need our patch (`patches/@microsoft__msgraph-sdk-core…`).
 */

/** Graph's limit of requests per JSON batch. */
const BATCH_SIZE = 20
/** Graph's JSON error, for every status that is not a success. */
const ERRORS = { XXX: createODataErrorFromDiscriminatorValue }
/**
 * For a call that sends mail: the SDK tries it again only when Graph says it did not
 * process it (429, 503). A 504 may come after Graph sent the mail.
 */
const RETRY_ONLY_UNPROCESSED = [new RetryHandlerOptions({ retryUnprocessedMutationsOnly: true })]

const parseNodes = new ParseNodeFactoryRegistry()
parseNodes.registerDefaultDeserializer(JsonParseNodeFactory, new InMemoryBackingStoreFactory())
const writers = new SerializationWriterFactoryRegistry()
writers.registerDefaultSerializer(JsonSerializationWriterFactory)

/**
 * A model of the SDK read from Graph's JSON, such as a recurrence kept in the database
 * (the SDK reads its dates as `DateOnly`).
 */
function fromJson<Read extends SdkModel>(json: unknown, factory: SdkFactory<Read>): Read {
  // The SDK returns the model its factory names, typed as any model
  // eslint-disable-next-line typescript/no-unsafe-type-assertion
  return parseNodes.deserializeFromJson(JSON.stringify(json), factory) as Read
}

/** A model of the SDK as Graph's JSON, such as a recurrence to keep in the database. */
function toJson<Written extends SdkModel>(
  model: Written,
  serializer: SdkSerializer<Written>,
): unknown {
  return JSON.parse(writers.serializeToJsonAsString(model, serializer))
}

/**
 * Request headers with one `Prefer` header that holds these preferences. One value, joined
 * here: the SDK mangles a header of several values (`,ab` for `a` and `b`).
 */
function prefer(...preferences: string[]): Record<string, string[]> {
  return { Prefer: [preferences.join(', ')] }
}

/**
 * What Graph said in a refusal the SDK threw. Any other error (no answer, or one the SDK
 * could not read) has no status, and its message.
 */
function refusalOf(error: unknown): GraphRefusal {
  if (!isRecord(error) || typeof error.responseStatusCode !== 'number') {
    const message = error instanceof Error ? error.message : undefined
    return { status: undefined, code: undefined, message, requestId: undefined }
  }
  const main = isRecord(error.errorEscaped) ? error.errorEscaped : {}
  const requestIds = isRecord(error.responseHeaders) ? error.responseHeaders['request-id'] : []
  const requestId = Array.isArray(requestIds) ? requestIds[0] : undefined
  return {
    status: error.responseStatusCode,
    code: typeof main.code === 'string' ? main.code : undefined,
    message: typeof main.message === 'string' ? main.message : undefined,
    requestId: typeof requestId === 'string' ? requestId : undefined,
  }
}

/** The status of a refusal the SDK threw, `undefined` for any other error. */
function statusOf(error: unknown): number | undefined {
  return refusalOf(error).status
}

/** What Graph said, for the server log: the status, its error code and message, and its id of the request for its support. */
function said({ status, code, message, requestId }: GraphRefusal): string {
  if (status === undefined) {
    return `no readable answer${message ? ` (${message})` : ''}`
  }
  const error = `${code ?? '(no code)'}${message ? `: ${message}` : ''}`
  return `${status} ${error} (request-id ${requestId ?? 'unknown'})`
}

/** Anything but a success, or no readable answer, as Graph being unavailable. */
function unavailable(refusal: GraphRefusal): Error {
  return new ProviderError('unavailable', `Microsoft Graph failed with ${said(refusal)}`)
}

/** How the body of one answer of a batch is read as a model of the SDK. */
type BodyReader = <Item extends SdkModel>(factory: SdkFactory<Item>) => Item | undefined

/**
 * Graph's answer to one request of a batch, with this status and body. A refusal is read as
 * the SDK reads one of a call on its own, so `statusOf` and `withSession` make the same of it.
 */
function answerOf(status: number | undefined, body: BodyReader): GraphAnswer {
  function read<Item extends SdkModel>(factory: SdkFactory<Item>): Item | undefined {
    if (status === undefined) {
      throw new Error('Microsoft Graph sent no answer to a request of the batch')
    }
    if (!httpStatus.isSuccess(status)) {
      const refused = body<SdkODataError>(createODataErrorFromDiscriminatorValue)
      throw Object.assign(new Error(`Microsoft Graph refused a request of the batch (${status})`), {
        responseStatusCode: status,
        errorEscaped: refused?.errorEscaped,
      })
    }
    return body<Item>(factory)
  }
  return { status, read }
}

/** The SDK's client for one access token; the SDK gives the token to Graph's hosts only. */
function sessionFor(token: string): GraphSession {
  const adapter = new GraphRequestAdapter(
    new GraphAzureIdentityAuthenticationProvider({
      // Better Auth's token, which Better Auth refreshes when it expires
      getToken: () => Promise.resolve({ token, expiresOnTimestamp: Number.POSITIVE_INFINITY }),
    }),
  )

  async function collect<Item extends SdkModel, Entry>(
    page: GraphPage<Item> | undefined,
    { limit, collection }: { limit: number; collection: GraphCollection<Item, Entry> },
  ): Promise<Collected<Entry>> {
    const entries: Entry[] = []
    const headers = new RequestHeaders()
    for (const [name, values] of Object.entries(collection.headers ?? {})) {
      headers.add(name, ...values)
    }
    const iterator = new PageIterator<Item>(
      adapter,
      // The SDK's iterator reads a page without a `value` list as an error, as it should
      // eslint-disable-next-line typescript/no-unsafe-type-assertion
      page as ConstructorParameters<typeof PageIterator<Item>>[1],
      item => {
        const entry = collection.parse(item)
        if (entry !== undefined) {
          entries.push(entry)
        }
        return entries.length < limit
      },
      collection.page,
      ERRORS,
      { headers },
    )
    await iterator.iterate()
    return { entries, more: iterator.getOdataNextLink() !== undefined }
  }

  async function batch(requests: readonly SdkRequest[]): Promise<GraphAnswer[]> {
    if (requests.length === 0) {
      return []
    }
    /*
     * The SDK sends batches of Graph's 20 requests at most, one after another: Graph runs
     * four requests of one in the mailbox at a time, as many as Outlook allows.
     */
    const content = new BatchRequestContentCollection(adapter, ERRORS, BATCH_SIZE)
    for (const [index, request] of requests.entries()) {
      content.addBatchRequest(request, String(index))
    }
    const answers = await content.postAsync()
    if (!answers) {
      throw new Error('Microsoft Graph sent no answer to the batch')
    }
    const statuses = await answers.getResponsesStatusCodes()
    if ([...statuses.values()].includes(httpStatus.unauthorized)) {
      throw new providerAuth.UnauthorizedError()
    }
    return requests.map((_, index) => {
      const id = String(index)
      return answerOf(statuses.get(id), factory =>
        answers.getParsableResponseById(id, parseNodes, factory),
      )
    })
  }

  async function collectEach<Item extends SdkModel, Entry, Reading extends { request: SdkRequest }>(
    readings: readonly Reading[],
    options: { limit: number; collection: GraphCollection<Item, Entry> },
  ): Promise<(Reading & Collected<Entry>)[]> {
    const answers = await batch(readings.map(({ request }) => request))
    // Every first page read before any next link is followed, so a refused one throws at once
    const pages = answers.map(answer => answer.read<GraphPage<Item>>(options.collection.page))
    return Promise.all(
      readings.map(async (reading, index) => ({
        ...reading,
        ...(await collect(pages[index], options)),
      })),
    )
  }

  // The SDK's client of `/me` and `/users`, the only part of Graph the adapters use
  return { api: createUsersServiceClient(adapter), collect, batch, collectEach }
}

/**
 * Calls Graph with the connection's access token, refreshed once when Graph refuses it.
 * A refused token again asks to sign in again (`reconnect`); any other failure throws what
 * `failure` makes of what Graph said (`unavailable` unless given).
 */
async function withSession<Result>(
  connection: Connection,
  call: (session: GraphSession) => Promise<Result>,
  { failure = unavailable }: { failure?: (refusal: GraphRefusal) => Error } = {},
): Promise<Result> {
  try {
    return await providerAuth.withToken(connection, token =>
      call(sessionFor(token)).catch((error: unknown) => {
        throw statusOf(error) === httpStatus.unauthorized
          ? new providerAuth.UnauthorizedError()
          : error
      }),
    )
  } catch (error) {
    if (error instanceof ProviderError) {
      throw error
    }
    throw failure(refusalOf(error))
  }
}

const graphClient = {
  withSession,
  fromJson,
  toJson,
  prefer,
  statusOf,
  said,
  retryOnlyUnprocessed: RETRY_ONLY_UNPROCESSED,
}

export default graphClient
