import isRecord from './is-record'

/** An id that the provider no longer knows (404). */
export interface Gone {
  id: string
  gone: true
}

/** Whether a provider answered an id with "no such event" (404) instead of the event. */
function isGone(entry: unknown): entry is Gone {
  return isRecord(entry) && entry.gone === true
}

export default isGone
