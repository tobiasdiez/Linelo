import type { Message, Participant, QueueItem, Suggestion } from '#shared/api/inbox'
import createInboxFixtures from '#shared/data/inbox-fixtures'
import fixtureAccount from '#shared/data/fixture-account'
import mailboxOwner from '#shared/data/mailbox-owner'
import queueItemKey from '#shared/utils/queue-item-key'
import signedInUser from '~/storybook/current-user'

/** Fixed reference time, so stories and tests do not change from day to day. */
const STORY_NOW = new Date('2026-10-12T10:30:00Z')

const storyItems = createInboxFixtures(STORY_NOW)

interface QueueItemOverrides {
  id?: string
  accountId?: string
  subject?: string
  messages?: [Message, ...Message[]]
  whyShown?: string
  suggestions?: Suggestion[]
  tier?: QueueItem['tier']
  assisted?: boolean
}

function participant(name: string): Participant {
  return { name, email: `${name.toLowerCase().replaceAll(' ', '.')}@northwind.co` }
}

function message(overrides: Partial<Message> = {}): Message {
  return {
    id: 'message-1',
    from: participant('Lena Hartmann'),
    replyTo: [],
    to: [mailboxOwner],
    cc: [],
    sentAt: STORY_NOW.toISOString(),
    body: 'Does Thursday work for the review call?',
    attachments: [],
    unread: true,
    ...overrides,
  }
}

function queueItem({
  id = 'thread-1',
  accountId = fixtureAccount.id,
  subject = 'Vendor review',
  messages = [message({ id: `${id}-message` })],
  whyShown = 'Reads like it asks you for an answer. Sent to you alone.',
  suggestions = [],
  tier = 'normal',
  assisted = false,
}: QueueItemOverrides = {}): QueueItem {
  const thread = { id, accountId, subject, messages }
  return { key: queueItemKey(thread), thread, whyShown, suggestions, tier, assisted }
}

/** A queue item from the app fixtures, with timestamps relative to `STORY_NOW`. */
function storyItem(threadId: string): QueueItem {
  const item = storyItems.find(entry => entry.thread.id === threadId)
  if (!item) {
    throw new Error(`Unknown fixture thread: ${threadId}`)
  }
  return item
}

/** A message of a fixture thread; the latest one unless `index` says otherwise. */
function storyMessage(threadId: string, index = -1): Message {
  const found = storyItem(threadId).thread.messages.at(index)
  if (!found) {
    throw new Error(`Fixture thread ${threadId} has no message at ${index}`)
  }
  return found
}

function isKind<Kind extends Suggestion['kind']>(
  suggestion: Suggestion,
  kind: Kind,
): suggestion is Extract<Suggestion, { kind: Kind }> {
  return suggestion.kind === kind
}

/** A suggestion of a fixture thread, checked to be of the expected kind. */
function storySuggestion<Kind extends Suggestion['kind']>(
  threadId: string,
  suggestionId: string,
  kind: Kind,
): Extract<Suggestion, { kind: Kind }> {
  const found = storyItem(threadId).suggestions.find(entry => entry.id === suggestionId)
  if (!found || !isKind(found, kind)) {
    throw new Error(`Fixture thread ${threadId} has no ${kind} suggestion ${suggestionId}`)
  }
  return found
}

/** Builders for inbox data, shared by stories and tests. */
const inboxBuilders = {
  now: STORY_NOW,
  mailboxOwner,
  account: fixtureAccount,
  signedInUser,
  participant,
  message,
  queueItem,
  storyItem,
  storyMessage,
  storySuggestion,
}

export default inboxBuilders
