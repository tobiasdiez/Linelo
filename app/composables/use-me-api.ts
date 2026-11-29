/** The signed-in user's endpoint; the specs' fake serves the same path. */
const paths = { me: '/api/me' } as const

/**
 * The signed-in user's endpoint, answering what Nitro infers for the route. During server
 * rendering, it forwards the request's cookie; in the browser, it is `$fetch`.
 */
function useMeApi() {
  const fetch = useRequestFetch()
  return {
    /** `GET /api/me`: the signed-in user and their mail accounts. */
    me: () => fetch(paths.me),
  }
}

useMeApi.paths = paths

export default useMeApi
