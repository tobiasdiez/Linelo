import type { Participant, QueueItem, TaskDraft } from '../api/inbox'

export type TerminalAction =
  | {
      kind: 'reply'
      body: string
      to: Participant[]
      cc: Participant[]
      /** Created after the reply was sent. */
      followUpTask?: TaskDraft
    }
  | { kind: 'handled' }
  | { kind: 'delegate'; to: Participant; note: string }
  | { kind: 'task'; task: TaskDraft }

/** A resolved item and the action that resolved it, so undo knows what to revert. */
export interface Resolution {
  item: QueueItem
  kind: TerminalAction['kind']
}

/** Plain, serializable queue state, so it can live in `useState`. */
export interface QueueState {
  /** Items still to decide, in the order they are shown. */
  pending: QueueItem[]
  /** Items resolved in this session, most recent last. Used for undo and to keep them out of refreshes. */
  resolved: Resolution[]
}

/**
 * Pure operations on the queue of items waiting for a decision. Every
 * operation returns new state, so the caller decides where state lives.
 * Items are addressed by their `key`, which changes when new mail arrives in a thread.
 */
function create(items: readonly QueueItem[]): QueueState {
  return { pending: [...items], resolved: [] }
}

/** The item to decide now, or `undefined` at inbox zero. */
function current(state: QueueState): QueueItem | undefined {
  return state.pending[0]
}

/** Moves the item out of the queue. Unknown or already resolved items leave the state as is. */
function resolve(state: QueueState, key: string, kind: TerminalAction['kind']): QueueState {
  const item = state.pending.find(entry => entry.key === key)
  if (!item) {
    return state
  }
  return {
    pending: state.pending.filter(entry => entry !== item),
    resolved: [...state.resolved, { item, kind }],
  }
}

/** How the item was resolved in this session, if it was. */
function resolution(state: QueueState, key: string): Resolution | undefined {
  return state.resolved.find(entry => entry.item.key === key)
}

/** Puts a resolved item back at the front of the queue. */
function undo(state: QueueState, key: string): QueueState {
  const entry = resolution(state, key)
  if (!entry) {
    return state
  }
  return {
    pending: [entry.item, ...state.pending.filter(item => item.thread.id !== entry.item.thread.id)],
    resolved: state.resolved.filter(other => other !== entry),
  }
}

/**
 * Takes a fresh list from the server. The current item stays as it is, so
 * nothing changes under the user's eyes; everything after it is replaced by
 * the server's list, minus what was resolved in this session (the mailbox may
 * not reflect it yet) and minus the current item's thread.
 */
function refresh(state: QueueState, items: readonly QueueItem[]): QueueState {
  const shown = current(state)
  const resolvedKeys = new Set(state.resolved.map(entry => entry.item.key))
  const next = items.filter(
    item => !resolvedKeys.has(item.key) && item.thread.id !== shown?.thread.id,
  )
  return { pending: shown ? [shown, ...next] : next, resolved: state.resolved }
}

const decisionQueue = { create, current, resolve, resolution, undo, refresh }

export default decisionQueue
