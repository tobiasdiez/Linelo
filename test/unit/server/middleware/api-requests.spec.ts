import { describe, expect, it } from 'vite-plus/test'
import apiServer from '../api-server'
import { eventHandler } from 'h3'
import httpStatus from '#shared/utils/http-status'

const MAX_BODY_BYTES = 2_097_152

/** What Linelo's own `$fetch` sends with a small JSON body. */
const json = { 'Content-Type': 'application/json', 'Content-Length': '120' }

/** Routes that answer 200 whatever they get, behind the check. */
function setup() {
  const ok = eventHandler(() => ({ ok: true }))
  return apiServer.serve(
    {
      'post /api/notes': ok,
      'delete /api/notes/:id': ok,
      'get /api/notes': ok,
      'post /api/auth/sign-in': ok,
    },
    apiServer.services(),
  )
}

describe('api requests', () => {
  it.each([
    ['JSON from the same origin', { ...json, 'Sec-Fetch-Site': 'same-origin' }],
    ['JSON with a charset', { ...json, 'Content-Type': 'Application/JSON; charset=utf-8' }],
    ['JSON from a client that sends no fetch metadata', json],
    ['the largest body', { ...json, 'Content-Length': String(MAX_BODY_BYTES) }],
  ])('lets %s through', async (_, headers) => {
    expect.hasAssertions()

    const { status } = await setup()('/api/notes', { method: 'POST', headers })

    expect(status).toBe(httpStatus.ok)
  })

  it.each([
    ['JSON from another site', { ...json, 'Sec-Fetch-Site': 'cross-site' }, httpStatus.forbidden],
    ['JSON from a sibling site', { ...json, 'Sec-Fetch-Site': 'same-site' }, httpStatus.forbidden],
    [
      'a cross-site form post, before its content type',
      { 'Content-Type': 'text/plain', 'Sec-Fetch-Site': 'cross-site' },
      httpStatus.forbidden,
    ],
    [
      'a form post',
      { ...json, 'Content-Type': 'application/x-www-form-urlencoded' },
      httpStatus.unsupportedMediaType,
    ],
    ['plain text', { ...json, 'Content-Type': 'text/plain' }, httpStatus.unsupportedMediaType],
    ['a post without a content type', { 'Content-Length': '120' }, httpStatus.unsupportedMediaType],
    [
      'a body without a length (chunked)',
      { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' },
      httpStatus.lengthRequired,
    ],
    [
      'a body larger than 2 MB',
      { ...json, 'Content-Length': String(MAX_BODY_BYTES + 1) },
      httpStatus.payloadTooLarge,
    ],
    [
      'a length that is not a number',
      { ...json, 'Content-Length': 'many' },
      httpStatus.payloadTooLarge,
    ],
  ])('refuses %s', async (_, headers, status) => {
    expect.hasAssertions()

    const answer = await setup()('/api/notes', { method: 'POST', headers })

    expect(answer.status).toBe(status)
  })

  it('lets a post without a body through, and refuses it from another site', async () => {
    expect.hasAssertions()

    const send = setup()

    const answers = await Promise.all([
      send('/api/notes', { method: 'POST' }),
      send('/api/notes', { method: 'POST', headers: { 'Content-Length': '0' } }),
      send('/api/notes', { method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' } }),
    ])

    expect(answers.map(answer => answer.status)).toStrictEqual([
      httpStatus.ok,
      httpStatus.ok,
      httpStatus.forbidden,
    ])
  })

  it('refuses a cross-site delete, which has no body to check', async () => {
    expect.hasAssertions()

    const send = setup()

    const answers = await Promise.all([
      send('/api/notes/note-1', { method: 'DELETE' }),
      send('/api/notes/note-1', { method: 'DELETE', headers: { 'Sec-Fetch-Site': 'cross-site' } }),
    ])

    expect(answers.map(answer => apiServer.errorOf(answer))).toStrictEqual([
      { status: 200, statusMessage: undefined },
      { status: 403, statusMessage: 'Cross-site request' },
    ])
  })

  it('leaves reading and Better Auth’s own routes alone', async () => {
    expect.hasAssertions()

    const send = setup()
    const crossSite = { 'Sec-Fetch-Site': 'cross-site' }

    const answers = await Promise.all([
      send('/api/notes', { headers: crossSite }),
      send('/api/auth/sign-in', { method: 'POST', headers: { ...crossSite, ...json } }),
    ])

    expect(answers.map(answer => answer.status)).toStrictEqual([httpStatus.ok, httpStatus.ok])
  })
})
