import type { ListedMessage, MailProvider, Mailbox, ProviderThread } from '#server/mail/types'
import type { Connection as MailConnection } from '#server/accounts/types'
import type { Participant } from '#shared/api/inbox'
import { vi } from 'vite-plus/test'

const MARA: Participant = { name: 'Mara Lindqvist', email: 'mara.lindqvist@northwind.co' }

type Connection = MailConnection & {
  accessToken: ReturnType<typeof vi.fn<MailConnection['accessToken']>>
}

/** A connection whose token is `stored-token`, or `refreshed-token` when a refresh is forced. */
function fakeConnection(id = 'account-1', address: Participant = MARA): Connection {
  return {
    account: { id, address },
    accessToken: vi.fn<MailConnection['accessToken']>(async options =>
      options?.force ? 'refreshed-token' : 'stored-token',
    ),
  }
}

type Spy<Name extends keyof MailProvider> = ReturnType<
  typeof vi.fn<Extract<MailProvider[Name], (...args: never[]) => unknown>>
>

type Provider = MailProvider & {
  listUnreadIds: Spy<'listUnreadIds'>
  listUnread: Spy<'listUnread'>
  loadThreads: Spy<'loadThreads'>
  listSent: Spy<'listSent'>
  setRead: Spy<'setRead'>
  reply: Spy<'reply'>
  forward: Spy<'forward'>
}

/** The latest unread message of each thread, as a listing names it, newest first. */
function listed(threads: readonly ProviderThread[]): ListedMessage[] {
  return threads
    .flatMap(thread => {
      const message = thread.messages.findLast(entry => entry.unread)
      return message ? [{ id: message.id, threadId: thread.id, receivedAt: message.sentAt }] : []
    })
    .toSorted((first, second) => Date.parse(second.receivedAt) - Date.parse(first.receivedAt))
}

/**
 * A provider whose unread mail is these threads, which needs `Mail.ReadWrite` and
 * `Mail.Send`, marks anything as read, and sends anything. It lists no envelopes and
 * no sent mail unless told to.
 */
function fakeProvider(threads: ProviderThread[] = []): Provider {
  return {
    mailScopes: ['Mail.ReadWrite', 'Mail.Send'],
    listUnreadIds: vi.fn<MailProvider['listUnreadIds']>(async () => listed(threads)),
    listUnread: vi.fn<MailProvider['listUnread']>(async () => []),
    loadThreads: vi.fn<MailProvider['loadThreads']>(async (_, threadIds) => {
      const byId = new Map(threads.map(thread => [thread.id, thread]))
      const found = threadIds.flatMap(id => byId.get(id) ?? [])
      return { threads: found, finished: threadIds.filter(id => !byId.has(id)) }
    }),
    listSent: vi.fn<MailProvider['listSent']>(async () => []),
    setRead: vi.fn<MailProvider['setRead']>(async () => undefined),
    reply: vi.fn<MailProvider['reply']>(async () => undefined),
    forward: vi.fn<MailProvider['forward']>(async () => undefined),
  }
}

/** A Microsoft mailbox with a fake provider listing these threads. */
function fakeMailbox(
  id: string,
  address: Participant = MARA,
  threads: ProviderThread[] = [],
): Mailbox & { provider: Provider; connection: Connection } {
  return {
    providerId: 'microsoft',
    provider: fakeProvider(threads),
    connection: fakeConnection(id, address),
  }
}

const mailFakes = { connection: fakeConnection, provider: fakeProvider, mailbox: fakeMailbox }

export default mailFakes
