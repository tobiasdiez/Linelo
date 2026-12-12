/** What a refusal says about the request: it does not fit, names nothing of the user's, or clashes with what is there. */
export type RefusalKind = 'invalid' | 'not-found' | 'conflict'

/**
 * A request a calendar module refuses, with a sentence saying why. The API answers it
 * as 400, 404 or 409 (`server/utils/to-api-error.ts`); failed provider calls are
 * `ProviderError`s instead.
 */
class RefusalError extends Error {
  readonly kind: RefusalKind

  constructor(kind: RefusalKind, message: string) {
    super(message)
    this.name = 'RefusalError'
    this.kind = kind
  }
}

export default RefusalError
