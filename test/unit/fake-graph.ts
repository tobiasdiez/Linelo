import { onTestFinished, vi } from 'vite-plus/test'
import httpStatus from '#shared/utils/http-status'
import isRecord from '#shared/utils/is-record'

/*
 * A stand-in for Microsoft Graph behind the global `fetch`, which the Graph SDK calls: it
 * answers every call, and each request of a JSON batch, and records it.
 */

const GRAPH = 'https://graph.microsoft.com/v1.0'

/** A call as the fake sees it. */
interface GraphRequest {
  method: string
  url: URL
  headers: Record<string, string>
  body: unknown
}

type Answer = (request: GraphRequest) => { status: number; body?: unknown }

/** `Content-Type` for `content-type`: the SDK sends header names in lower case. */
function headerName(name: string): string {
  return name.replaceAll(/(?:^|-)[a-z]/g, start => start.toUpperCase())
}

function headersOf(value: unknown): Record<string, string> {
  const headers = value instanceof Headers ? Object.fromEntries(value.entries()) : value
  return isRecord(headers)
    ? Object.fromEntries(
        Object.entries(headers).map(([key, entry]) => [headerName(key), String(entry)]),
      )
    : {}
}

/** The JSON body of a call as the Graph SDK sends it (bytes), or `undefined` for none. */
function bodyOf(init: RequestInit | undefined): unknown {
  const body = init?.body
  if (typeof body === 'string') {
    return body ? JSON.parse(body) : undefined
  }
  const bytes = body instanceof ArrayBuffer || ArrayBuffer.isView(body) ? body : undefined
  const text = bytes ? new TextDecoder().decode(bytes) : ''
  return text ? JSON.parse(text) : undefined
}

/**
 * Graph's answer with this status and JSON body. A failure comes with Graph's JSON error, and
 * says to retry at once (Graph sends `Retry-After` with 429 and 503), so the SDK's retries
 * take no time in a test.
 */
function respond({ status, body }: { status: number; body?: unknown }): Response {
  if (status >= httpStatus.badRequest) {
    return Response.json(body ?? { error: { code: 'Refused' } }, {
      status,
      headers: { 'Retry-After': '0' },
    })
  }
  return body === undefined ? new Response(undefined, { status }) : Response.json(body, { status })
}

/** A request inside a JSON batch, as Graph receives it. */
interface BatchedRequest {
  id: string
  method: string
  url: URL
  headers: Record<string, string>
  body: unknown
}

/**
 * The requests of a JSON batch (`POST /$batch`), or `undefined` for any other call. Each
 * carries the token of the batch, as Graph reads it.
 */
function batchedOf({
  method,
  url,
  body,
  authorization,
}: {
  method: string
  url: URL
  body: unknown
  authorization: string | undefined
}): BatchedRequest[] | undefined {
  if (method !== 'POST' || !url.pathname.endsWith('/$batch')) {
    return undefined
  }
  const requests = isRecord(body) && Array.isArray(body.requests) ? body.requests : []
  return requests.filter(isRecord).map(request => ({
    id: String(request.id),
    method: String(request.method),
    url: new URL(`${GRAPH}${String(request.url)}`),
    headers: {
      ...(authorization === undefined ? {} : { Authorization: authorization }),
      ...headersOf(request.headers),
    },
    body: request.body,
  }))
}

/**
 * Graph's answer to a JSON batch of these requests: the status and JSON body `answer` gives
 * each, a failure with Graph's JSON error.
 */
function batchAnswer<Batched extends { id: string }>(
  requests: readonly Batched[],
  answer: (request: Batched) => { status: number; body?: unknown },
): Response {
  return Response.json({
    responses: requests.map(request => {
      const { status, body } = answer(request)
      const answered =
        status >= httpStatus.badRequest ? (body ?? { error: { code: 'Refused' } }) : body
      return {
        id: request.id,
        status,
        headers: answered === undefined ? {} : { 'Content-Type': 'application/json' },
        ...(answered === undefined ? {} : { body: answered }),
      }
    }),
  })
}

/** Lets the Graph SDK call this `fetch` for the rest of the test. */
function useFetch<Fetch extends typeof globalThis.fetch>(fetch: Fetch): Fetch {
  vi.stubGlobal('fetch', fetch)
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  return fetch
}

/**
 * A stand-in for Microsoft Graph for the rest of the test: answers every request with
 * `answer`, inside a JSON batch or not, records the requests (`calls`) and the batches, and
 * fails the requests with `status` when it says so.
 */
function fakeGraph(answer: Answer, { status }: { status?: () => number | undefined } = {}) {
  const calls: GraphRequest[] = []
  const batches: GraphRequest[][] = []
  function answerRequest(call: GraphRequest): { status: number; body?: unknown } {
    calls.push(call)
    const forced = status?.()
    return forced === undefined
      ? answer(call)
      : { status: forced, body: { error: { code: 'Forced' } } }
  }
  const fetch = useFetch(
    vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input)
      const headers = headersOf(init?.headers)
      const call = { method: init?.method ?? 'GET', url, headers, body: bodyOf(init) }
      const batched = batchedOf({ ...call, authorization: headers.Authorization })
      if (batched) {
        batches.push(batched)
        return batchAnswer(batched, answerRequest)
      }
      return respond(answerRequest(call))
    }),
  )
  return { fetch, calls, batches }
}

const fakeGraphs = {
  graph: fakeGraph,
  useFetch,
  bodyOf,
  respond,
  batchedOf,
  batchAnswer,
  url: GRAPH,
}

export default fakeGraphs
