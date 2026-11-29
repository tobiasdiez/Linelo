/**
 * Why an API call failed, when the server says (`data.reason`): Linelo lost access
 * to the mailbox, the account did not grant a permission the call needs, or the
 * mailbox did not confirm a send (`server/accounts/http-error.ts`).
 */
export type ApiErrorReason = 'reconnect' | 'consent' | 'uncertain'
