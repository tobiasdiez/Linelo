// Imported, not auto-imported, so the route specs run on the h3 that Nitro runs
import { createError, defineEventHandler } from 'h3'
import httpStatus from '#shared/utils/http-status'

/** Far more than any reply or forward Linelo sends (100 000 characters of text at most). */
const MAX_BODY_BYTES = 2_097_152
/** Methods that change nothing: no check. */
const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Why a request is refused before it reaches a route. */
interface Refusal {
  statusCode: number
  statusMessage: string
}

/** Better Auth's own routes check their requests themselves. */
function isChecked(path: string): boolean {
  return path.startsWith('/api/') && !path.startsWith('/api/auth/')
}

/** Whether the request carries a body: one of some length, or one sent in chunks. */
function hasBody(headers: Headers): boolean {
  const length = headers.get('Content-Length')
  return (length !== null && length !== '0') || headers.has('Transfer-Encoding')
}

/**
 * Refused: a request from anywhere but the same origin (browsers say so in
 * `Sec-Fetch-Site`; clients without it are let through). With a body, also any content
 * type but JSON (a form or plain-text post needs no CORS preflight), a body without a
 * length (chunked) or longer than 2 MB.
 */
function refusalOf(headers: Headers): Refusal | undefined {
  const site = headers.get('Sec-Fetch-Site')
  if (site !== null && site !== 'same-origin') {
    return { statusCode: httpStatus.forbidden, statusMessage: 'Cross-site request' }
  }
  if (!hasBody(headers)) {
    return undefined
  }
  const [mediaType = ''] = (headers.get('Content-Type') ?? '').split(';')
  if (mediaType.trim().toLowerCase() !== 'application/json') {
    return { statusCode: httpStatus.unsupportedMediaType, statusMessage: 'Expected JSON' }
  }
  const length = headers.get('Content-Length')
  if (length === null) {
    return { statusCode: httpStatus.lengthRequired, statusMessage: 'Length required' }
  }
  if (!(Number(length) <= MAX_BODY_BYTES)) {
    return { statusCode: httpStatus.payloadTooLarge, statusMessage: 'Request too large' }
  }
  return undefined
}

/**
 * API requests that change something only come from Linelo's own pages, and a body is
 * JSON of a known, bounded size. Checked before anything else, signing in included.
 */
export default defineEventHandler(event => {
  if (SAFE_METHODS.has(event.method) || !isChecked(event.path)) {
    return
  }
  const refusal = refusalOf(event.headers)
  if (refusal) {
    throw createError(refusal)
  }
})
