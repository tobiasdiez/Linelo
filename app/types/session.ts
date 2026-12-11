import type { MailAccount } from '#shared/api/me'

/** The signed-in person, as the app knows them. */
export interface SessionUser {
  name: string
  /** The address the user signed in with. */
  email: string
  /** The user's mail accounts. */
  accounts: MailAccount[]
}

/** What the sign-in page explains: why the user is (back) there. */
export type SignInNotice = 'cancelled' | 'approval' | 'reconnect' | 'expired' | 'taken' | 'failed'

/** What the calendar's connect state explains after coming back from Microsoft. */
export type ConnectNotice = 'cancelled' | 'failed'

/** Why the app sent the user to sign in: Linelo lost access to the mailbox, or the session ended. */
export type SignInReason = 'reconnect' | 'expired'
