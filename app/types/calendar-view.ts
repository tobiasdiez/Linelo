/** The calendar page's view model (`app/utils/week-days.ts`, `app/components/calendar`). */

import type { CalendarSuggestion, WeekEvent } from '#shared/api/calendar'

export type WeekRow =
  | { kind: 'event'; key: string; event: WeekEvent }
  | { kind: 'suggestion'; key: string; suggestion: CalendarSuggestion }

export interface WeekDay {
  kind: 'day'
  date: string
  today: boolean
  rows: WeekRow[]
  /** Sources of the suggestions not shown yet: "more from Choir". */
  moreFrom: string[]
}

/** Free days in a row; one day when `from` and `to` are the same. */
export interface FreeRun {
  kind: 'free'
  from: string
  to: string
}

export type WeekGroup = WeekDay | FreeRun

/**
 * Of the week and of the picker's listing: `idle` before the first load (also while
 * rendering on the server), `loading` while fetched with skeletons, `failed` when the
 * main calendar did not answer, `consent` when Linelo has no calendar access.
 */
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'failed' | 'consent'

/** The line under the week header. */
export type WeekNotice =
  | { kind: 'none' }
  | { kind: 'choose' }
  | { kind: 'nothing-new' }
  | { kind: 'unreachable'; names: readonly string[] }
  | { kind: 'all-unreachable' }
