import { describe, expect, it, vi } from 'vite-plus/test'
import type { ApiServices } from '#server/utils/define-api-handler'
import ProviderError from '#server/accounts/provider-error'
import type { ReplyRequest } from '#shared/api/inbox'
import apiServer from '../api-server'
import forward from '#server/api/mail/forward.post'
import httpStatus from '#shared/utils/http-status'
import inbox from '#server/api/inbox.get'
import inboxSync from '#server/api/inbox/sync.post'
import isRecord from '#shared/utils/is-record'
import mailboxOwner from '#shared/data/mailbox-owner'
import me from '#server/api/me.get'
import rankingFakes from '../../ranking-fakes'
import read from '#server/api/mail/read.post'
import reply from '#server/api/mail/reply.post'

const { errorOf } = apiServer

const routes = {
  'get /api/me': me,
  'get /api/inbox': inbox,
  'post /api/inbox/sync': inboxSync,
  'post /api/mail/read': read,
  'post /api/mail/reply': reply,
  'post /api/mail/forward': forward,
}

/** Mara with one mailbox and one unread message in it, indexed, and the mail routes served for her. */
async function setupMail() {
  const { db, accountId, mailbox } = await rankingFakes.synced({
    unread: [rankingFakes.envelope('m1')],
  })
  const mailboxesOf = vi.fn<ApiServices['mailboxesOf']>(async () => [mailbox])
  const send = apiServer.serve(
    routes,
    apiServer.services({ mailboxesOf, ranking: apiServer.ranking(db) }),
  )
  function post(path: string, body: unknown) {
    return send(path, { method: 'POST', body })
  }
  const replying: ReplyRequest = {
    accountId,
    messageId: 'm1',
    markAsRead: ['m1'],
    body: 'Thanks, Lena.',
    to: [rankingFakes.lena],
    cc: [],
  }
  return { accountId, mailbox, mailboxesOf, send, post, replying }
}

/** The threads of the queue's items. */
function queued({ body }: { body: unknown }): unknown[] {
  const items: unknown[] = isRecord(body) && Array.isArray(body.items) ? body.items : []
  return items.map(item => (isRecord(item) && isRecord(item.thread) ? item.thread.id : undefined))
}

describe('mail api', () => {
  it('answers who is signed in with their accounts, and no one when signed out', async () => {
    expect.hasAssertions()
    const { send, accountId } = await setupMail()
    const signedOut = apiServer.serve(routes, apiServer.services({ userOf: async () => undefined }))

    const [signedIn, nobody] = await Promise.all([send('/api/me'), signedOut('/api/me')])

    expect(signedIn).toStrictEqual({
      status: 200,
      body: {
        user: { name: apiServer.mara.name, email: apiServer.mara.email },
        accounts: [{ id: accountId, address: mailboxOwner, provider: 'microsoft' }],
      },
    })
    expect(nobody).toStrictEqual({ status: 200, body: { user: rankingFakes.none, accounts: [] } })
  })

  it('answers the queue, and a sync step', async () => {
    expect.hasAssertions()
    const { send, post, accountId } = await setupMail()

    const queue = await send('/api/inbox?limit=5')
    const step = await post('/api/inbox/sync', { start: false })

    expect([queue.status, queued(queue)]).toStrictEqual([httpStatus.ok, [`${accountId}:thread-m1`]])
    expect(step).toStrictEqual({ status: 200, body: { status: 'done' } })
  })

  it('marks as read, records it in the index, and answers 204', async () => {
    expect.hasAssertions()
    const { post, send, accountId, mailbox } = await setupMail()

    const answer = await post('/api/mail/read', { accountId, messageIds: ['m1'], read: true })

    expect(answer).toStrictEqual({ status: 204, body: undefined })
    expect(mailbox.provider.setRead).toHaveBeenCalledExactlyOnceWith(
      mailbox.connection,
      ['m1'],
      true,
    )
    expect(queued(await send('/api/inbox'))).toStrictEqual([])
  })

  it('sends a reply and a forward, and answers 204', async () => {
    expect.hasAssertions()
    const { post, mailbox, replying } = await setupMail()
    const { body: _text, cc: _cc, ...action } = replying

    const answers = await Promise.all([
      post('/api/mail/reply', replying),
      post('/api/mail/forward', { ...action, to: [rankingFakes.lena], note: '' }),
    ])

    expect(answers).toStrictEqual([
      { status: 204, body: undefined },
      { status: 204, body: undefined },
    ])
    expect(mailbox.provider.reply).toHaveBeenCalledExactlyOnceWith(mailbox.connection, {
      messageId: 'm1',
      body: 'Thanks, Lena.',
      to: [rankingFakes.lena],
      cc: [],
    })
    expect(mailbox.provider.forward).toHaveBeenCalledExactlyOnceWith(mailbox.connection, {
      messageId: 'm1',
      to: [rankingFakes.lena],
      note: '',
    })
  })

  it('refuses a cross-site action and one that does not fit, before reaching a mailbox', async () => {
    expect.hasAssertions()
    const { send, post, mailboxesOf, replying } = await setupMail()

    const crossSite = await send('/api/mail/reply', {
      method: 'POST',
      body: replying,
      headers: { 'Sec-Fetch-Site': 'cross-site' },
    })
    const empty = await post('/api/mail/reply', { ...replying, body: ' ' })

    expect([errorOf(crossSite), errorOf(empty)]).toStrictEqual([
      { status: 403, statusMessage: 'Cross-site request' },
      { status: 400, statusMessage: 'Invalid request', data: { field: 'body' } },
    ])
    expect(mailboxesOf).not.toHaveBeenCalled()
  })

  it('answers 404 for an account that is not the user’s, and 401 when the mailbox refuses', async () => {
    expect.hasAssertions()
    vi.spyOn(console, 'error').mockReturnValue()
    const { send, post, mailboxesOf, replying } = await setupMail()

    const unknown = await post('/api/mail/reply', { ...replying, accountId: 'someone-else' })
    mailboxesOf.mockRejectedValueOnce(new ProviderError('reconnect', 'Refused'))
    const refused = await send('/api/inbox')

    expect([errorOf(unknown), errorOf(refused)]).toStrictEqual([
      { status: 404, statusMessage: 'No such mail account' },
      { status: 401, statusMessage: 'Sign in again', data: { reason: 'reconnect' } },
    ])
  })
})
