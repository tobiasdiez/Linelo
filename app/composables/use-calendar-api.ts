import type { DecisionRequest, SourceRequest, TimeRange } from '#shared/api/calendar'

/** The calendar's endpoints; the specs' fake serves the same paths. */
const paths = {
  week: '/api/calendar/week',
  sync: '/api/calendar/sync',
  decisions: '/api/calendar/decisions',
  decision: (id: string) => `/api/calendar/decisions/${encodeURIComponent(id)}` as const,
  calendars: '/api/calendars',
  sources: '/api/calendars/sources',
  source: (id: string) => `/api/calendars/sources/${encodeURIComponent(id)}` as const,
} as const

/**
 * The calendar and calendar-source endpoints, answering what Nitro infers for each route.
 * During server rendering, it forwards the request's cookie; in the browser, it is `$fetch`.
 */
function useCalendarApi() {
  const fetch = useRequestFetch()
  return {
    /** `GET /api/calendar/week`: the events and suggestions within `range`. */
    week: (range: TimeRange) => fetch(paths.week, { query: range }),
    /** `POST /api/calendar/sync`: brings the copies in the main calendar up to date. */
    sync: () => fetch(paths.sync, { method: 'POST' }),
    /** `POST /api/calendar/decisions`: accepts or dismisses a suggestion. */
    decide: (body: DecisionRequest) => fetch(paths.decisions, { method: 'POST', body }),
    /** `DELETE /api/calendar/decisions/:id`: undoes a decision. */
    undo: (decisionId: string) => fetch(paths.decision(decisionId), { method: 'DELETE' }),
    /** `GET /api/calendars`: the account's calendars, and which are sources. */
    calendars: () => fetch(paths.calendars),
    /** `POST /api/calendars/sources`: makes a calendar a source. */
    addSource: (body: SourceRequest) => fetch(paths.sources, { method: 'POST', body }),
    /** `DELETE /api/calendars/sources/:id`: stops suggesting from a source. */
    removeSource: (sourceId: string) => fetch(paths.source(sourceId), { method: 'DELETE' }),
  }
}

useCalendarApi.paths = paths

export default useCalendarApi
