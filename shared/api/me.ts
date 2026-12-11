import type { Participant } from './inbox'

/** A connected account whose mailbox feeds the inbox. */
export interface MailAccount {
  id: string
  /** The provider id, for example `microsoft`. */
  provider: string
  address: Participant
}

/** `GET /api/me`: the signed-in user and their mail accounts; `user: null` when signed out. */
export interface MeResponse {
  user: { name: string; email: string } | null
  accounts: MailAccount[]
}
