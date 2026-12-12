import type { ApiServices, ApiUser } from '#server/utils/api-services'
import { createApp, createRouter, eventHandler, toWebHandler } from 'h3'
import type { EventHandler } from 'h3'
import type { Mailbox } from '#server/mail/types'
import ProviderError from '#server/accounts/provider-error'
import apiRequests from '#server/middleware/api-requests'
import type createDatabase from '#server/db/client'
import httpStatus from '#shared/utils/http-status'
import isRecord from '#shared/utils/is-record'
import rankingFakes from '../ranking-fakes'

/*
 * The API routes on h3, as Nitro serves them: the requests checked first
 * (`server/middleware/api-requests.ts`), the services on every request
 * (`server/middleware/services.ts`), here fakes, and the routes by method and path.
 */

const MARA: ApiUser = { id: 'user-mara', name: 'Mara Lindqvist', email: 'mara@northwind.co' }

/** What a test sends: a JSON body (with its type and length, as Linelo's `$fetch` sends it), or raw text. */
interface Sent {
  method?: 'GET' | 'POST' | 'DELETE'
  body?: unknown
  raw?: string
  headers?: Record<string, string>
}

/** An answer: its status and its JSON body, `undefined` when it has none. */
interface Answer {
  status: number
  body: unknown
}

function unused(name: string): () => never {
  return () => {
    throw new Error(`The test did not expect ${name}`)
  }
}

/**
 * The mail and ranking contexts as `server/utils` wires them: the user's mailboxes from
 * `mailboxesOf`, the ranking on this database with the clock at `now` and no judge.
 */
function mail(
  db: ReturnType<typeof createDatabase>['db'],
  mailboxesOf: (userId: string) => Promise<readonly Mailbox[]>,
  now: Date = rankingFakes.now,
): Pick<ApiServices, 'mailOf' | 'rankingOf'> {
  return {
    mailOf: async userId => ({ mailboxes: await mailboxesOf(userId) }),
    rankingOf: async userId => ({
      db,
      mailboxes: await mailboxesOf(userId),
      key: rankingFakes.key,
      judgeFor: () => undefined,
      now: () => now,
    }),
  }
}

/** Services with Mara signed in, without mailboxes, calendars or ranking unless the test gives them. */
function services(overrides: Partial<ApiServices> = {}): ApiServices {
  return {
    userOf: async () => MARA,
    mailOf: async () => ({ mailboxes: [] }),
    calendarOf: () => Promise.reject(new ProviderError('consent', 'No account has a calendar')),
    rankingOf: unused('the ranking'),
    ...overrides,
  }
}

/** Serves `routes` (`'post /api/mail/read'` to its handler) with `apiServices`; resolves a request to its answer. */
function serve(routes: Readonly<Record<string, EventHandler>>, apiServices: ApiServices) {
  const router = createRouter()
  for (const [route, handler] of Object.entries(routes)) {
    const [method = '', path = ''] = route.split(' ')
    router.use(path, handler, method === 'get' || method === 'post' ? method : 'delete')
  }
  const app = createApp()
  app.use(apiRequests)
  app.use(
    eventHandler(event => {
      event.context.services = apiServices
    }),
  )
  app.use(router)
  const handle = toWebHandler(app)

  return async function send(path: string, sent: Sent = {}): Promise<Answer> {
    const {
      method = 'GET',
      body,
      raw = body === undefined ? undefined : JSON.stringify(body),
    } = sent
    const headers = new Headers()
    if (raw !== undefined) {
      headers.set('Content-Type', 'application/json')
      headers.set('Content-Length', String(new TextEncoder().encode(raw).byteLength))
    }
    for (const [name, value] of Object.entries(sent.headers ?? {})) {
      headers.set(name, value)
    }
    const response = await handle(
      new Request(`http://linelo.test${path}`, { method, headers, body: raw }),
    )
    const text = await response.text()
    return { status: response.status, body: text ? JSON.parse(text) : undefined }
  }
}

/** The error of an answer, as the app reads it: status, message and `data`. */
function errorOf({ status, body }: Answer) {
  const { statusMessage, data } = isRecord(body) ? body : {}
  return { status, statusMessage, ...(data === undefined ? {} : { data }) }
}

/**
 * What a request schema found wrong, from h3's 400 (`Validation Error`, with the
 * `ZodError` as `data`, its issues in its message): each issue's path and sentence.
 * `undefined` for any other answer.
 */
function issuesOf({ status, body }: Answer): { path: unknown; message: unknown }[] | undefined {
  const { statusMessage, data } = isRecord(body) ? body : {}
  const { message } = isRecord(data) ? data : {}
  if (
    status !== httpStatus.badRequest ||
    statusMessage !== 'Validation Error' ||
    typeof message !== 'string'
  ) {
    return undefined
  }
  const issues: unknown = JSON.parse(message)
  return Array.isArray(issues)
    ? issues.map((issue: unknown) => {
        const { path, message: sentence } = isRecord(issue) ? issue : {}
        return { path, message: sentence }
      })
    : undefined
}

const apiServer = { mara: MARA, services, mail, serve, errorOf, issuesOf }

export default apiServer
