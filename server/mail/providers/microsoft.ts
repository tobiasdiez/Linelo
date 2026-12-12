import type {
  Collected,
  GraphAnswer,
  GraphCollection,
  GraphRefusal,
  GraphSession,
  SdkApi,
  SdkAttachment,
  SdkMessage,
  SdkMessageCollectionResponse,
  SdkRecipient,
  SdkRequest,
} from '../../microsoft/types'
import type { Connection, ProviderErrorKind } from '../../accounts/types'
import type {
  Envelope,
  ListedMessage,
  Listing,
  LoadedThreads,
  MailProvider,
  OutgoingForward,
  OutgoingReply,
  SentEnvelope,
} from '../types'
import {
  createMessageCollectionResponseFromDiscriminatorValue,
  createMessageFromDiscriminatorValue,
} from '@microsoft/msgraph-sdk/models/index.js'
import type { MessagesRequestBuilderGetQueryParameters } from '@microsoft/msgraph-sdk-users/users/item/mailFolders/item/messages/index.js'
import type { Participant } from '#shared/api/inbox'
import ProviderError from '../../accounts/provider-error'
import type { RequestConfiguration } from '@microsoft/kiota-abstractions'
import commentHtml from './comment-html'
import graphClient from '../../microsoft/graph-client'
import httpStatus from '#shared/utils/http-status'
import microsoftFolders from './microsoft-folders'
import microsoftMessages from './microsoft-messages'
import uniqueById from '#shared/utils/unique-by-id'

/*
 * Microsoft Graph adapter: the only code that knows about Outlook. Calls Graph through the
 * Graph SDK, in JSON batches where it reads or marks several things at once.
 */

/** Message ids that survive moves between folders, so marking as read does not fail after an inbox rule ran. */
const IMMUTABLE_IDS = 'IdType="ImmutableId"'
const TEXT_BODIES = 'outlook.body-content-type="text"'
const BY_IMMUTABLE_ID = graphClient.prefer(IMMUTABLE_IDS)
const TEXT_BY_IMMUTABLE_ID = graphClient.prefer(IMMUTABLE_IDS, TEXT_BODIES)
/** Graph's error code for a token without the permission the call needs (here: `Mail.Send`). */
const ACCESS_DENIED = 'ErrorAccessDenied'
/** How many of a conversation's newest messages come with it. */
const CONVERSATION_SIZE = 25
/** Ids per request of the id listing, Graph's largest page of messages. */
const ID_PAGE = 1000
/** Graph requires `$orderby` properties to appear first in `$filter`; this one matches every message. */
const ANY_TIME = 'receivedDateTime ge 1900-01-01T00:00:00Z'
const MESSAGE_FIELDS: readonly (keyof SdkMessage)[] = [
  'id',
  'conversationId',
  'parentFolderId',
  'subject',
  'from',
  'sender',
  'replyTo',
  'toRecipients',
  'ccRecipients',
  'sentDateTime',
  'receivedDateTime',
  'isRead',
  'isDraft',
  'uniqueBody',
  'body',
]
const LISTED_FIELDS: readonly (keyof SdkMessage)[] = ['id', 'conversationId', 'receivedDateTime']
/** What the ranking reads about a message: its envelope, marks and own text. */
const ENVELOPE_FIELDS: readonly (keyof SdkMessage)[] = [
  ...LISTED_FIELDS,
  'subject',
  'from',
  'sender',
  'toRecipients',
  'ccRecipients',
  'bodyPreview',
  'importance',
  'inferenceClassification',
  'flag',
  'uniqueBody',
  'body',
]
const SENT_FIELDS: readonly (keyof SdkMessage)[] = ['toRecipients', 'ccRecipients', 'sentDateTime']
const ATTACHMENT_FIELDS: readonly (keyof SdkAttachment)[] = ['id', 'name', 'size', 'isInline']
/** Well-known folders whose messages are not shown in a thread. */
const HIDDEN_FOLDERS = ['deleteditems', 'junkemail']

/** The List-Unsubscribe header, as the one extended property expanded on each message. */
const LIST_UNSUBSCRIBE_EXPAND = `singleValueExtendedProperties($filter=id eq '${microsoftMessages.listUnsubscribe}')`

const LISTED: GraphCollection<SdkMessage, ListedMessage> = {
  page: createMessageCollectionResponseFromDiscriminatorValue,
  headers: BY_IMMUTABLE_ID,
  parse: microsoftMessages.parseListed,
}
const ENVELOPES: GraphCollection<SdkMessage, Envelope> = {
  page: createMessageCollectionResponseFromDiscriminatorValue,
  headers: TEXT_BY_IMMUTABLE_ID,
  parse: microsoftMessages.parseEnvelope,
}
const SENT: GraphCollection<SdkMessage, SentEnvelope> = {
  page: createMessageCollectionResponseFromDiscriminatorValue,
  parse: microsoftMessages.parseSent,
}

/** A listing of one folder's unread mail, by the folder's id. */
type FolderListing = Listing & {
  folder: string
  /** Only messages received at or after this time (ISO 8601). */
  after?: string | undefined
}

/** A folder's unread messages as ids, as the first round of a judge page lists them. */
type FolderIds = Collected<ListedMessage> & { folder: string }

/** What to read of each unread message, and how to parse it. */
interface UnreadReading<Entry> {
  fields: readonly (keyof SdkMessage)[]
  collection: GraphCollection<SdkMessage, Entry>
  expand?: string[]
}

/**
 * The query of up to `limit` unread messages of a folder, newest first, received at or
 * before `before` and at or after `after` when given. The time filter comes first, as Graph
 * requires for `$orderby`, and continues a listing.
 */
function unreadQuery<Entry>(
  { limit, before, after }: FolderListing,
  { fields, collection, expand = [] }: UnreadReading<Entry>,
): RequestConfiguration<MessagesRequestBuilderGetQueryParameters> {
  const bounds = [
    ...(before ? [`receivedDateTime le ${new Date(before).toISOString()}`] : []),
    ...(after ? [`receivedDateTime ge ${new Date(after).toISOString()}`] : []),
  ]
  const time = bounds.length > 0 ? bounds.join(' and ') : ANY_TIME
  return {
    queryParameters: {
      filter: `${time} and isRead eq false`,
      orderby: ['receivedDateTime desc'],
      select: [...fields],
      ...(expand.length > 0 ? { expand } : {}),
      top: limit,
    },
    ...(collection.headers ? { headers: collection.headers } : {}),
  }
}

/** The unread messages of several folders, the first page of each in one batch. */
function readEachUnread<Entry>(
  session: GraphSession,
  { folders, ...listing }: Omit<FolderListing, 'folder'> & { folders: readonly string[] },
  reading: UnreadReading<Entry>,
): Promise<(Collected<Entry> & { folder: string })[]> {
  const readings = folders.map(folder => ({
    folder,
    request: session.api.me.mailFolders
      .byMailFolderId(folder)
      .messages.toGetRequestInformation(unreadQuery({ ...listing, folder }, reading)),
  }))
  return session.collectEach(readings, { limit: listing.limit, collection: reading.collection })
}

/** The unread messages of one folder, as a listing goes on from where a request ended. */
async function readUnread<Entry>(
  session: GraphSession,
  listing: FolderListing,
  reading: UnreadReading<Entry>,
): Promise<Collected<Entry>> {
  const page = await session.api.me.mailFolders
    .byMailFolderId(listing.folder)
    .messages.get(unreadQuery(listing, reading))
  return session.collect(page, { limit: listing.limit, collection: reading.collection })
}

/** Messages of several folders as one listing: each message once, newest first. */
function newestFirst<Entry extends ListedMessage>(entries: readonly Entry[]): Entry[] {
  return uniqueById(entries).toSorted(
    (first, second) => Date.parse(second.receivedAt) - Date.parse(first.receivedAt),
  )
}

/**
 * Where a judge page lies, from the newest ids of each folder: the folders that hold its
 * `limit` newest messages, and when the oldest of them was received. No folders when there
 * are no messages.
 */
function pageScope(
  listings: readonly FolderIds[],
  limit: number,
): { folders: string[]; after: string | undefined } {
  const onPage = newestFirst(
    listings.flatMap(({ folder, entries }) => entries.map(entry => ({ ...entry, folder }))),
  ).slice(0, limit)
  return {
    folders: [...new Set(onPage.map(entry => entry.folder))],
    after: onPage.at(-1)?.receivedAt,
  }
}

/** The request for the newest messages of a conversation, across folders. */
function conversationRequest(api: SdkApi, conversationId: string): SdkRequest {
  const escaped = conversationId.replaceAll("'", "''")
  return api.me.messages.toGetRequestInformation({
    queryParameters: {
      // Across folders, so the user's own replies from Sent Items are part of the thread
      filter: `${ANY_TIME} and conversationId eq '${escaped}'`,
      orderby: ['receivedDateTime desc'],
      select: [...MESSAGE_FIELDS],
      expand: [`attachments($select=${ATTACHMENT_FIELDS.join(',')})`],
      top: CONVERSATION_SIZE,
    },
    headers: TEXT_BY_IMMUTABLE_ID,
  })
}

/**
 * The messages of a conversation from Graph's answer, or `failed` (logged) when Graph
 * refused it.
 */
function conversationOf(answer: GraphAnswer | undefined): SdkMessage[] | 'failed' {
  try {
    const page = answer?.read<SdkMessageCollectionResponse>(
      createMessageCollectionResponseFromDiscriminatorValue,
    )
    return page?.value ?? []
  } catch (error) {
    console.warn('Loading a conversation from Microsoft Graph failed', graphClient.statusOf(error))
    return 'failed'
  }
}

/**
 * The threads of the conversations, in their order, and the conversations with nothing
 * unread left, in one batch with the lookups of the hidden folders. A conversation that
 * failed to load is in neither and logged; a refused token fails them all, so it is
 * refreshed.
 */
async function loadConversations(
  session: GraphSession,
  conversationIds: readonly string[],
): Promise<LoadedThreads> {
  const answers = await session.batch([
    ...microsoftFolders.wellKnownLookups(session.api, HIDDEN_FOLDERS),
    ...conversationIds.map(id => conversationRequest(session.api, id)),
  ])
  const hiddenFolderIds = microsoftFolders.wellKnownIds(HIDDEN_FOLDERS, answers)
  const loaded: LoadedThreads = { threads: [], finished: [] }
  let failures = 0
  for (const [index, conversationId] of conversationIds.entries()) {
    const messages = conversationOf(answers[HIDDEN_FOLDERS.length + index])
    if (messages === 'failed') {
      failures += 1
      continue
    }
    const thread = microsoftMessages.toThread(
      microsoftMessages.parseList(messages),
      hiddenFolderIds,
    )
    if (thread) {
      loaded.threads.push(thread)
    } else {
      loaded.finished.push(conversationId)
    }
  }
  // Never report an empty inbox when it just did not load
  if (failures > 0 && failures === conversationIds.length) {
    throw new ProviderError('unavailable', 'No conversation could be loaded from Microsoft Graph')
  }
  return loaded
}

/**
 * The ids of the newest `limit` unread messages of a folder, from its first request of
 * 1,000: further requests of 1,000, each continuing by time from the last message of the one
 * before (it repeats, and is counted once), which stays right when mail is read while the
 * listing runs. It ends when Graph has no more, or when a request brings nothing new (more
 * messages of one second than a request holds).
 */
async function listFolderIds(
  session: GraphSession,
  first: FolderIds,
  limit: number,
): Promise<ListedMessage[]> {
  const found = new Map<string, ListedMessage>()
  let read: Collected<ListedMessage> | undefined = first
  while (read) {
    const { entries, more }: Collected<ListedMessage> = read
    const fresh = entries.filter(entry => !found.has(entry.id))
    for (const entry of fresh) {
      found.set(entry.id, entry)
    }
    const last = entries.at(-1)
    read =
      more && fresh.length > 0 && last && found.size < limit
        ? // Each request continues where the last one ended
          // eslint-disable-next-line eslint/no-await-in-loop
          await readUnread(
            session,
            { folder: first.folder, limit: ID_PAGE, before: last.receivedAt },
            { fields: LISTED_FIELDS, collection: LISTED },
          )
        : undefined
  }
  return [...found.values()].slice(0, limit)
}

/** The ids of the newest `limit` unread messages across the folders with unread mail. */
async function listIds(session: GraphSession, limit: number): Promise<ListedMessage[]> {
  const folders = await microsoftFolders.unreadFolderIds(session)
  const firsts = await readEachUnread(
    session,
    { folders, limit: ID_PAGE },
    { fields: LISTED_FIELDS, collection: LISTED },
  )
  const perFolder = await Promise.all(firsts.map(first => listFolderIds(session, first, limit)))
  return newestFirst(perFolder.flat()).slice(0, limit)
}

/**
 * The folders a judge page reads, and from when. One folder holds the whole page; with
 * several, the newest ids of each (cheap to list) say which folders hold the page's
 * messages and when its oldest message was received, so texts are read only for those.
 */
async function scopeOf(
  session: GraphSession,
  listing: Listing,
): Promise<{ folders: string[]; after: string | undefined }> {
  const folders = await microsoftFolders.unreadFolderIds(session)
  if (folders.length <= 1) {
    return { folders, after: undefined }
  }
  const listings = await readEachUnread(
    session,
    { ...listing, folders },
    {
      fields: LISTED_FIELDS,
      collection: LISTED,
    },
  )
  return pageScope(listings, listing.limit)
}

/**
 * A judge page across the folders with unread mail. Its texts are read by time, from its
 * oldest message on, not by a count per folder: a message read in between then makes the
 * page shorter, and the page still holds every unread message from its oldest one up to
 * `before`, which the sync relies on.
 */
async function readPage(session: GraphSession, listing: Listing): Promise<Envelope[]> {
  const { folders, after } = await scopeOf(session, listing)
  const pages = await readEachUnread(
    session,
    { ...listing, folders, after },
    { fields: ENVELOPE_FIELDS, collection: ENVELOPES, expand: [LIST_UNSUBSCRIBE_EXPAND] },
  )
  return newestFirst(pages.flatMap(page => page.entries)).slice(0, listing.limit)
}

/**
 * What a refused send means, by Graph's status and error code (401 is handled before:
 * refresh and try once more; 429 and 503 the SDK tried again). No readable answer, or a
 * server error other than 503: Graph's front end may have passed the mail on before failing,
 * so it may be out. 403 with `ErrorAccessDenied`: the permission to send is missing or was
 * revoked, which signing in again fixes; any other 403 (a send restriction) is not. Anything
 * else (400, 404 for a message that is gone, 429, 503) was refused before sending.
 */
function sendFailure({ status, code }: GraphRefusal): ProviderErrorKind {
  if (status === undefined) {
    return 'uncertain'
  }
  if (status === httpStatus.forbidden) {
    return code === ACCESS_DENIED ? 'reconnect' : 'unavailable'
  }
  if (status >= httpStatus.internalServerError && status !== httpStatus.serviceUnavailable) {
    return 'uncertain'
  }
  return 'unavailable'
}

/** The error for a refused send: what it means, with what Graph said for the server log. */
function sendRefused(refusal: GraphRefusal): Error {
  return new ProviderError(
    sendFailure(refusal),
    `Microsoft Graph refused a send with ${graphClient.said(refusal)}`,
  )
}

/** Participants as Graph's recipients. */
function recipients(list: readonly Participant[]): SdkRecipient[] {
  return list.map(({ name, email }) => ({ emailAddress: { name, address: email } }))
}

/** For a send: no retry of a send Graph may have processed, by immutable id. */
const SEND = { headers: BY_IMMUTABLE_ID, options: graphClient.retryOnlyUnprocessed }

/** Creates the Microsoft Graph mail provider. */
function createMicrosoftProvider(): MailProvider {
  const { withSession } = graphClient

  async function setRead(
    connection: Connection,
    messageIds: readonly string[],
    read: boolean,
  ): Promise<void> {
    if (messageIds.length === 0) {
      return
    }
    await withSession(connection, async session => {
      const answers = await session.batch(
        messageIds.map(id =>
          session.api.me.messages
            .byMessageId(id)
            .toPatchRequestInformation({ isRead: read }, { headers: BY_IMMUTABLE_ID }),
        ),
      )
      for (const answer of answers) {
        // A message deleted in the meantime has nothing left to mark; any other refusal throws
        if (answer.status !== httpStatus.notFound) {
          answer.read<SdkMessage>(createMessageFromDiscriminatorValue)
        }
      }
    })
  }

  /**
   * Graph quotes the original below the comment; the recipients are explicit, so the mail is
   * exactly what the composer showed. A 401 is retried once with a refreshed token: Graph
   * refused it before acting, so nothing is sent twice.
   */
  async function reply(
    connection: Connection,
    { messageId, body, to, cc }: OutgoingReply,
  ): Promise<void> {
    await withSession(
      connection,
      session =>
        session.api.me.messages.byMessageId(messageId).reply.post(
          {
            comment: commentHtml(body),
            message: { toRecipients: recipients(to), ccRecipients: recipients(cc) },
          },
          SEND,
        ),
      { failure: sendRefused },
    )
  }

  /** Graph includes the original's attachments and puts the note above it. */
  async function forward(
    connection: Connection,
    { messageId, to, note }: OutgoingForward,
  ): Promise<void> {
    await withSession(
      connection,
      session =>
        session.api.me.messages
          .byMessageId(messageId)
          .forward.post({ comment: commentHtml(note), toRecipients: recipients(to) }, SEND),
      { failure: sendRefused },
    )
  }

  return {
    // `Mail.ReadWrite` to read and mark as read (the smallest scope that can), `Mail.Send` to send replies and forwards
    mailScopes: ['Mail.ReadWrite', 'Mail.Send'],
    listUnreadIds: (connection, { limit }) =>
      withSession(connection, session => listIds(session, limit)),
    listUnread: (connection, listing) =>
      withSession(connection, session => readPage(session, listing)),
    loadThreads: async (connection, threadIds) =>
      threadIds.length === 0
        ? { threads: [], finished: [] }
        : withSession(connection, session => loadConversations(session, threadIds)),
    listSent: (connection, { limit }) =>
      withSession(connection, async session => {
        const page = await session.api.me.mailFolders.byMailFolderId('sentitems').messages.get({
          queryParameters: { select: [...SENT_FIELDS], orderby: ['sentDateTime desc'], top: limit },
        })
        const { entries } = await session.collect(page, { limit, collection: SENT })
        return entries
      }),
    setRead,
    reply,
    forward,
  }
}

export default createMicrosoftProvider
