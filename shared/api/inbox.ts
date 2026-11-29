/** The inbox on the wire: its requests and answers, and the threads and suggestions they carry. */

export interface Participant {
  name: string
  email: string
}

export interface Attachment {
  id: string
  name: string
  sizeBytes: number
}

export interface Message {
  id: string
  from: Participant
  /**
   * Where replies go instead of `from`, when set (contact forms, ticketing systems
   * and mailing lists send from a no-reply address). Empty for most mail.
   */
  replyTo: Participant[]
  to: Participant[]
  cc: Participant[]
  /** ISO 8601 timestamp. */
  sentAt: string
  /**
   * Plain text, paragraphs separated by blank lines.
   * TODO: Render sanitized HTML bodies once that is its own feature.
   */
  body: string
  attachments: Attachment[]
  /** Not read yet in the mailbox. Mark as handled marks exactly these as read. */
  unread: boolean
}

/** A conversation, ordered oldest to newest. The last message is the one being decided. */
export interface Thread {
  /** Opaque and unique across accounts. */
  id: string
  /** The connected account the thread lives in, so actions reach the right mailbox. */
  accountId: string
  subject: string
  messages: [Message, ...Message[]]
}

export interface TaskDraft {
  title: string
  /** Natural-language due date as understood by the task manager, for example "Wednesday". */
  due?: string
}

export interface ReplySuggestion {
  kind: 'reply'
  id: string
  label: string
  draft: string
  followUpTask?: TaskDraft
}

export interface HandledSuggestion {
  kind: 'handled'
  id: string
  label: string
}

export interface TaskSuggestion {
  kind: 'task'
  id: string
  label: string
  task: TaskDraft
}

/** A structured suggestion. Up to three per item, addressed by position (1 to 3). */
export type Suggestion = ReplySuggestion | HandledSuggestion | TaskSuggestion

/** The band of a queue item's score. */
export type Tier = 'high' | 'normal' | 'low'

export interface QueueItem {
  /**
   * Identifies the decision: the thread plus its latest unread message. New mail
   * in a resolved thread gets a new key, so the thread can come back.
   */
  key: string
  thread: Thread
  /** Why this thread is shown now, in one or two sentences. */
  whyShown: string
  suggestions: Suggestion[]
  /** The band of its score. Never shown. */
  tier: Tier
  /** A model's reading is behind the suggestions: they carry the AI badge. */
  assisted: boolean
}

/** `GET /api/inbox?limit=&start=` */
export interface InboxResponse {
  /** In the order to decide them. */
  items: QueueItem[]
  /**
   * Nothing worth showing yet, and a sync could change that (`items` is then empty):
   * the page asks for the starting batch, or runs the sync to its end.
   */
  preparing: boolean
}

/** `POST /api/inbox/sync` */
export interface InboxSyncRequest {
  /** The starting batch: the newest 50 unread messages are read and judged first. */
  start: boolean
}

/** How far a sync step got: another step is running, there is more to do, or nothing is left to judge. */
export type StepResult = 'busy' | 'more' | 'done'

/**
 * `POST /api/inbox/sync`: one sync step for each of the user's mailboxes. `done`: nothing is
 * left to judge in any of them, which includes messages the judge did not answer for (they
 * keep the rules' score until a later sync asks again); `busy`: another step was working on a
 * mailbox (another tab), ask again a second later; `more` otherwise.
 */
export interface InboxSyncResponse {
  status: StepResult
}

/**
 * `POST /api/mail/read`: `read` resolves the messages (Mark as handled), `read: false` brings
 * them back (Undo); both are recorded in the index of unread mail too.
 */
export interface ReadStateRequest {
  accountId: string
  messageIds: string[]
  read: boolean
}

/** What a reply and a forward have in common: the message acted on, and what to mark as read. */
export interface MessageActionRequest {
  accountId: string
  /** The message acted on: the latest unread one of the thread. */
  messageId: string
  /** The thread's unread messages, marked as read once the mail is sent. */
  markAsRead: string[]
}

/** `POST /api/mail/reply` */
export interface ReplyRequest extends MessageActionRequest {
  /** Plain text, paragraphs separated by blank lines. */
  body: string
  to: Participant[]
  cc: Participant[]
}

/** `POST /api/mail/forward` */
export interface ForwardRequest extends MessageActionRequest {
  /** Exactly one recipient for now; a list, so several can follow without a new shape. */
  to: Participant[]
  /** Plain text; may be empty. */
  note: string
}
