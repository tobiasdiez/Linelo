import type { CalendarContext, Outcome } from '../calendar/types'
import type { EventHandler, EventHandlerRequest, H3Event } from 'h3'
// Imported, not auto-imported, so unit tests run the handlers on the h3 that Nitro runs
import {
  createError,
  defineEventHandler,
  getQuery,
  getRouterParams,
  readRawBody,
  sendNoContent,
  setResponseStatus,
} from 'h3'
import type { MailContext } from '../mail/types'
import ProviderError from '../accounts/provider-error'
import type { RankingContext } from '../ranking/types'
import type { Validated } from '#shared/utils/guards'
import actionRequest from '../mail/action-request'
import httpErrorOf from '../accounts/http-error'
import httpStatus from '#shared/utils/http-status'

/** The signed-in user, as the handlers see them. */
export interface ApiUser {
  id: string
  name: string
  email: string
}

/**
 * What the handlers reach the rest of the server through: `server/utils/services.ts`
 * wires it from the environment, `server/middleware/services.ts` puts it on every
 * request, and tests put fakes there instead.
 */
export interface ApiServices {
  /** The signed-in user of the request with these headers; `undefined` when signed out. */
  userOf: (headers: Headers) => Promise<ApiUser | undefined>
  /** The user's mail context: their mail accounts, ready to be asked for mail. */
  mailOf: (userId: string) => Promise<MailContext>
  /** The user's calendar context; throws `consent` when no account has a calendar. */
  calendarOf: (userId: string) => Promise<CalendarContext>
  /** The user's ranking context: their mailboxes, with the index and the judges (`server/utils/ranking.ts`). */
  rankingOf: (userId: string) => Promise<RankingContext>
}

declare module 'h3' {
  interface H3EventContext {
    services?: ApiServices
  }
}

/** A request as a handler runs it: the signed-in user, the path's parameters, and the services. */
export interface ApiRequest {
  user: ApiUser
  params: Readonly<Record<string, string | undefined>>
  services: ApiServices
}

/** What a parser makes of the query or the body: the request, or the field that does not fit and, maybe, why. */
export type Parsed<Value> = Validated<Value> | { value?: undefined; field: string; message: string }

/** Answers a route; a failed provider call (`ProviderError`) is thrown. */
type Run<Body, Value> = (request: ApiRequest, value: Value) => Promise<Outcome<Body>>

interface SignedOutAnswer<Body> {
  /** The answer when nobody is signed in, instead of 401. */
  signedOut?: () => Body
}

/** A handler that reads its request from the query. */
interface QueryHandler<Value, Body> extends SignedOutAnswer<Body> {
  query: (query: Readonly<Record<string, unknown>>) => Parsed<Value>
  run: Run<Body, Value>
}

/** A handler that reads its request from the JSON body. */
interface BodyHandler<Value, Body> extends SignedOutAnswer<Body> {
  body: (body: unknown) => Parsed<Value>
  run: Run<Body, Value>
}

/** A handler that reads nothing but the user and the path. */
interface PlainHandler<Body> extends SignedOutAnswer<Body> {
  run: (request: ApiRequest) => Promise<Outcome<Body>>
}

type Handler<Value, Body> =
  | QueryHandler<Value, Body>
  | BodyHandler<Value, Body>
  | PlainHandler<Body>

type Route<Body> = EventHandler<EventHandlerRequest, Promise<Body>>

type Result = Extract<Outcome, { result: string }>['result']
type Refusal = Extract<Outcome, { refusal: string }>['refusal']

const RESULTS: Readonly<Record<Result, number>> = {
  ok: httpStatus.ok,
  created: httpStatus.created,
  done: httpStatus.noContent,
}
const REFUSALS: Readonly<Record<Refusal, number>> = {
  'invalid': httpStatus.badRequest,
  'not-found': httpStatus.notFound,
  'conflict': httpStatus.conflict,
}

function servicesOf(event: H3Event): ApiServices {
  const { services } = event.context
  if (!services) {
    throw new Error('The request has no services (server/middleware/services.ts)')
  }
  return services
}

function invalid(parsed: Exclude<Parsed<unknown>, { field?: undefined }>): Error {
  return createError({
    statusCode: httpStatus.badRequest,
    statusMessage: 'message' in parsed ? parsed.message : 'Invalid request',
    data: { field: parsed.field },
  })
}

/** The request as the handler parses it from the query or the JSON body (`field: 'request'` when it is not JSON). */
async function parsedOf<Value, Body>(
  event: H3Event,
  handler: QueryHandler<Value, Body> | BodyHandler<Value, Body>,
): Promise<Parsed<Value>> {
  if ('query' in handler) {
    return handler.query(getQuery(event))
  }
  const read = actionRequest.parseBody(await readRawBody(event))
  return read ? handler.body(read.body) : { field: 'request' }
}

/** Parses the request, if the handler reads one, and runs the handler. */
async function answer<Value, Body>(
  event: H3Event,
  handler: Handler<Value, Body>,
  request: ApiRequest,
): Promise<Outcome<Body>> {
  if (!('query' in handler) && !('body' in handler)) {
    return handler.run(request)
  }
  const parsed = await parsedOf(event, handler)
  if (parsed.field !== undefined) {
    throw invalid(parsed)
  }
  return handler.run(request, parsed.value)
}

/** Answers the request; a failed provider call becomes its HTTP error (`httpErrorOf`). */
async function outcomeOf<Value, Body>(
  event: H3Event,
  handler: Handler<Value, Body>,
  request: ApiRequest,
): Promise<Outcome<Body>> {
  try {
    return await answer(event, handler, request)
  } catch (error) {
    if (!(error instanceof ProviderError)) {
      throw error
    }
    console.error('A provider call failed', error)
    throw createError(httpErrorOf(error))
  }
}

/**
 * An API route. A route that reads a body only takes JSON of a known size from Linelo's
 * own pages (403, 411, 413 or 415, `actionRequest.refusal`). Then the signed-in user
 * (401, or `signedOut`), the query or body as the handler parses it (400 with the field
 * that does not fit and, from the calendar's parsers, a sentence saying why), and the
 * outcome of `run`: `ok` 200, `created` 201, `done` 204; `invalid` 400, `not-found` 404,
 * `conflict` 409 with the refusal's message. A failed provider call answers as
 * `httpErrorOf` says (401 reconnect, 403 consent, 404, 503, 504 uncertain).
 */
function defineApiHandler<Value, Body>(
  handler: QueryHandler<Value, Body> | BodyHandler<Value, Body>,
): Route<Body>
function defineApiHandler<Body>(handler: PlainHandler<Body>): Route<Body>
function defineApiHandler<Value, Body>(handler: Handler<Value, Body>): Route<Body> {
  return defineEventHandler(async event => {
    const refused = 'body' in handler ? actionRequest.refusal(event.headers) : undefined
    if (refused) {
      throw createError(refused)
    }
    const services = servicesOf(event)
    const user = await services.userOf(event.headers)
    if (!user) {
      if (handler.signedOut) {
        return handler.signedOut()
      }
      throw createError({ statusCode: httpStatus.unauthorized, statusMessage: 'Not signed in' })
    }
    const request = { user, params: getRouterParams(event), services }
    const outcome = await outcomeOf(event, handler, request)
    if ('refusal' in outcome) {
      throw createError({ statusCode: REFUSALS[outcome.refusal], statusMessage: outcome.message })
    }
    if (outcome.result === 'done') {
      sendNoContent(event)
    } else {
      setResponseStatus(event, RESULTS[outcome.result])
    }
    return outcome.body
  })
}

/**
 * What a parser that says what is wrong in a sentence (`Value | string`, as the calendar's
 * do) made of the request, as a handler parses it: the sentence becomes the message of
 * the 400, `field` names what was read.
 */
export function described<Value extends object>(
  field: 'query' | 'request',
  value: Value | string,
): Parsed<Value> {
  return typeof value === 'string' ? { field, message: value } : { value }
}

export default defineApiHandler
