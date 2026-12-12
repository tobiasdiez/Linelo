import type {
  Attachment,
  ItemBody,
  Message,
  Recipient,
} from '@microsoft/msgraph-sdk/models/index.js'
import type { Envelope, ListedMessage, Marks, ProviderThread, SentEnvelope } from '../types'
import type {
  Attachment as InboxAttachment,
  Message as InboxMessage,
  Participant,
} from '#shared/api/inbox'

/** A Graph message, parsed into what the inbox needs plus what filtering and sorting need. */
interface GraphMessage {
  message: InboxMessage
  conversationId: string
  folderId: string | undefined
  subject: string
  isDraft: boolean
  /** When the message reached the mailbox, for sorting. */
  receivedAt: string
}

const UNKNOWN_SENDER: Participant = { name: 'Unknown sender', email: '' }
/** The extended property that holds the List-Unsubscribe header (PidTagListUnsubscribe). */
const LIST_UNSUBSCRIBE = 'String 0x1045'
const REPLY_PREFIXES = /^(?:\s*(?:re|fw|fwd|aw|wg)\s*:)+\s*/i

/** A time of the SDK's model as ISO 8601, or `undefined`. */
function isoOf(date: Date | null | undefined): string | undefined {
  return date ? date.toISOString() : undefined
}

function participant(recipient: Recipient | null | undefined): Participant | undefined {
  const email = recipient?.emailAddress?.address ?? ''
  const name = recipient?.emailAddress?.name ?? ''
  return email || name ? { name: name || email, email } : undefined
}

function participants(recipients: Recipient[] | null | undefined): Participant[] {
  return (recipients ?? []).map(entry => participant(entry)).filter(entry => entry !== undefined)
}

/** Removes every match, again and again, so that removing one tag cannot leave another behind. */
function removeAll(text: string, pattern: RegExp): string {
  let current = text
  let next = current.replaceAll(pattern, '')
  while (next !== current) {
    current = next
    next = current.replaceAll(pattern, '')
  }
  return current
}

/** Crude, for the rare body Graph sends as HTML despite asking for text. Vue renders it as text anyway. */
function htmlToText(html: string): string {
  const withoutCode = removeAll(html, /<(?<tag>style|script)[\s\S]*?<\/\k<tag>>/gi)
  const withBreaks = withoutCode
    .replaceAll(/<br\s*\/?>/gi, '\n')
    .replaceAll(/<\/(?:p|div|li|tr|h\d)>/gi, '\n\n')
  return removeAll(withBreaks, /<[^>]+>/g)
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
}

/** An `itemBody` as plain text with `\n` line breaks. */
function plainText(body: ItemBody | null | undefined): string {
  const content = body?.content ?? ''
  const plain = body?.contentType === 'html' ? htmlToText(content) : content
  return plain.replaceAll('\r\n', '\n').trim()
}

/** File attachments only: inline images are part of the body. */
function attachments(list: Attachment[] | null | undefined): InboxAttachment[] {
  return (list ?? []).flatMap(({ id, name, size, isInline }) =>
    id && name && !isInline ? [{ id, name, sizeBytes: size ?? 0 }] : [],
  )
}

/** Who sent the message: `from`, else `sender`. */
function senderOf(value: Message): Participant {
  return participant(value.from) ?? participant(value.sender) ?? UNKNOWN_SENDER
}

/** Only the part that is new in this message, the whole body where Graph has none; mail not written in Outlook may still quote history. */
function ownText(value: Message): string {
  return plainText(value.uniqueBody) || plainText(value.body)
}

/** Parses one message of a conversation, or `undefined` when it lacks what the inbox needs. */
function parse(value: Message): GraphMessage | undefined {
  const { id, conversationId } = value
  const sentAt = isoOf(value.sentDateTime)
  const receivedAt = isoOf(value.receivedDateTime) ?? sentAt
  if (!id || !conversationId || !receivedAt) {
    return undefined
  }
  const message: InboxMessage = {
    id,
    from: senderOf(value),
    replyTo: participants(value.replyTo),
    to: participants(value.toRecipients),
    cc: participants(value.ccRecipients),
    sentAt: sentAt ?? receivedAt,
    body: ownText(value),
    attachments: attachments(value.attachments),
    unread: value.isRead === false,
  }
  return {
    message,
    conversationId,
    folderId: value.parentFolderId ?? undefined,
    subject: value.subject ?? '',
    isDraft: value.isDraft === true,
    receivedAt,
  }
}

/** The messages of a conversation that have what the inbox needs. */
function parseList(messages: readonly Message[]): GraphMessage[] {
  return messages.map(entry => parse(entry)).filter(entry => entry !== undefined)
}

/** A message's id, conversation and time, or `undefined` when one is missing. */
function listedOf({ id, conversationId, receivedDateTime }: Message): ListedMessage | undefined {
  const receivedAt = isoOf(receivedDateTime)
  return id && conversationId && receivedAt
    ? { id, threadId: conversationId, receivedAt }
    : undefined
}

/**
 * Whether the message has a List-Unsubscribe header. The listing asked for it, so a
 * message without the extended property has none.
 */
function unsubscribable(value: Message): boolean {
  return (value.singleValueExtendedProperties ?? []).some(
    property =>
      property.id?.toLowerCase() === LIST_UNSUBSCRIBE.toLowerCase() &&
      (property.value ?? '').trim().length > 0,
  )
}

function marks(value: Message): Marks {
  return {
    unsubscribable: unsubscribable(value),
    importance: value.importance ?? 'normal',
    flagged: value.flag?.flagStatus === 'flagged',
    sorting: value.inferenceClassification ?? undefined,
  }
}

/** One message of a judge page, or `undefined` when it lacks what the ranking needs. */
function parseEnvelope(value: Message): Envelope | undefined {
  const listed = listedOf(value)
  if (!listed) {
    return undefined
  }
  return {
    ...listed,
    from: senderOf(value),
    to: participants(value.toRecipients),
    cc: participants(value.ccRecipients),
    subject: value.subject ?? '',
    preview: value.bodyPreview ?? '',
    text: ownText(value),
    marks: marks(value),
  }
}

/** Whom a sent message went to, or `undefined` for a message without a time. */
function parseSent(value: Message): SentEnvelope | undefined {
  const sentAt = isoOf(value.sentDateTime)
  return sentAt
    ? { to: participants(value.toRecipients), cc: participants(value.ccRecipients), sentAt }
    : undefined
}

/** The subject without reply and forward prefixes, which the thread view does not need. */
function cleanSubject(subject: string): string {
  return subject.replace(REPLY_PREFIXES, '').trim() || 'No subject'
}

/**
 * The thread of a conversation, with the conversation id as its id: drafts and
 * messages in hidden folders dropped, oldest to newest. `undefined` when nothing
 * unread is left to decide.
 */
function toThread(
  messages: readonly GraphMessage[],
  hiddenFolderIds: ReadonlySet<string>,
): ProviderThread | undefined {
  const shown = messages
    .filter(entry => !entry.isDraft && !(entry.folderId && hiddenFolderIds.has(entry.folderId)))
    .toSorted((first, second) => Date.parse(first.receivedAt) - Date.parse(second.receivedAt))
  const [first, ...rest] = shown.map(entry => entry.message)
  const latestUnread = shown.findLast(entry => entry.message.unread)
  if (!first || !latestUnread) {
    return undefined
  }
  return {
    id: latestUnread.conversationId,
    subject: cleanSubject(latestUnread.subject),
    messages: [first, ...rest],
  }
}

const microsoftMessages = {
  parseList,
  parseListed: listedOf,
  parseEnvelope,
  parseSent,
  toThread,
  listUnsubscribe: LIST_UNSUBSCRIBE,
}

export default microsoftMessages
