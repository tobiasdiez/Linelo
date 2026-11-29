import type { AccountErrorKind } from './types'

/** A failed call on a connected account, typed so the API can tell "sign in again" from "try again later". */
class ProviderError extends Error {
  readonly kind: AccountErrorKind

  constructor(kind: AccountErrorKind, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ProviderError'
    this.kind = kind
  }
}

export default ProviderError
