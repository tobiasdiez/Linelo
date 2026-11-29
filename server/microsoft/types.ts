/** The Microsoft Graph client shared by the mail and calendar adapters (`graph-client.ts`). */

/** One request of a JSON batch; its `id` names the response. */
export interface BatchRequest {
  id: string
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  url: string
  headers: Record<string, string>
  body?: unknown
}

export interface BatchResponse {
  id: string
  status: number
  body: unknown
}

/**
 * Graph's answer: the status; the parsed body of a success (`undefined` when it has
 * none, as a 204) or of a refusal (Graph's error); and Graph's id of the request, for its support.
 */
export interface GraphAnswer {
  status: number
  body: unknown
  requestId: string | undefined
}

/** What Graph said when it refused: its error code and message, as far as given, and its id of the request. */
export interface GraphRefusal {
  code: string | undefined
  message: string | undefined
  requestId: string | undefined
}

export interface GraphRequestInit {
  method?: string
  headers?: Record<string, string>
  body?: unknown
  /** What `request` and `list` throw for a status other than a success; `unavailable` unless given. */
  failure?: (status: number, refusal: GraphRefusal) => Error
  /**
   * The request sends mail: no answer (or none in time) means the mail may be out
   * (`uncertain`, not `unavailable`), and the body of a success is not read.
   */
  sendsMail?: boolean
}

/**
 * How to read a collection: what to call it in errors, the headers, how to parse a page,
 * and how many pages to read at most (5 unless given).
 */
export interface GraphCollection<Entry> {
  what: string
  headers?: Record<string, string>
  parse: (body: unknown) => Entry[]
  maxPages?: number
}

/** The entries read of a collection, and whether Graph has more. */
export interface Collected<Entry> {
  entries: Entry[]
  more: boolean
}

/** One of several collections read at once: where it starts, and how many entries to read. */
export interface Reading {
  path: string
  limit: number
}

/** Who a Graph call is for: the mailbox, and the token to call with. */
export interface GraphCaller {
  accountId: string
  token: string
}

export interface GraphClient {
  /**
   * One call within the mailbox's queue and the timeout. A refused token throws
   * `providerAuth.UnauthorizedError`, no answer `unavailable`; every other status is the caller's to judge.
   */
  send: (caller: GraphCaller, path: string, init?: GraphRequestInit) => Promise<GraphAnswer>
  /** `send`, with anything but a success reported as `unavailable` (or as `failure` says). Resolves to the body. */
  request: (caller: GraphCaller, path: string, init?: GraphRequestInit) => Promise<unknown>
  /**
   * Runs the requests in batches of 20, one batch at a time. Graph answers 200 even
   * when parts fail, so each response is the caller's to check (see `assertSucceeded`).
   */
  batch: (
    caller: GraphCaller,
    requests: readonly BatchRequest[],
  ) => Promise<Map<string, BatchResponse>>
  /**
   * Up to `limit` entries of the collection at `path`, completed by next links when Graph
   * answers short or an entry does not parse. Fails `unavailable` on a page that is not a list.
   */
  collect: <Entry>(
    caller: GraphCaller,
    path: string,
    options: { limit: number; collection: GraphCollection<Entry> },
  ) => Promise<Collected<Entry>>
  /** `collect` for a collection whose first page is `body`, such as an answer inside a batch. */
  collectFrom: <Entry>(
    caller: GraphCaller,
    body: unknown,
    options: { limit: number; collection: GraphCollection<Entry> },
  ) => Promise<Collected<Entry>>
  /** `collect` for several collections at once: their first pages in batches, the rest by next links. */
  collectEach: <Entry, Read extends Reading>(
    caller: GraphCaller,
    readings: readonly Read[],
    collection: GraphCollection<Entry>,
  ) => Promise<(Read & Collected<Entry>)[]>
  /** The entries of a collection, following `@odata.nextLink` for at most `maxPages` pages. */
  list: (
    caller: GraphCaller,
    path: string,
    options?: Pick<GraphRequestInit, 'headers' | 'failure'> & { maxPages?: number },
  ) => Promise<unknown[]>
}
