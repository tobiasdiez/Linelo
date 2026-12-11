import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test'
import type { QueueItem } from '#shared/api/inbox'
import type { TerminalAction } from '#shared/utils/decision-queue'
import fakeInbox from './fake-inbox-api'
import inboxBuilders from '~/data/inbox-builders'

const { participant, queueItem } = inboxBuilders
const lena = participant('Lena Hartmann')
const reply: TerminalAction = {
  kind: 'reply',
  body: 'Thursday works.',
  to: [lena],
  cc: [],
  followUpTask: { title: 'Send the sheet to Lena', due: 'Wednesday' },
}
const items = [queueItem({ id: 'a' }), queueItem({ id: 'b' }), queueItem({ id: 'c' })]
const REFILL_PAGE = useInboxQueue.pageSizes.refill

/**
 * A queue seeded with three items, the same on the server, with spies on the
 * adapters. With `tasks: 'succeed'` the task manager stands in for a connected
 * Todoist; with `stub` it is the real stub, which fails. Errors the queue logs
 * are kept out of the test output.
 */
function freshQueue({ tasks: taskManager = 'succeed' }: { tasks?: 'succeed' | 'stub' } = {}) {
  vi.restoreAllMocks()
  vi.spyOn(console, 'error').mockReturnValue()
  const api = fakeInbox.api(items)
  onTestFinished(() => api.restore())
  const mail = useMailActions()
  const tasks = useTaskManager()
  const spies = {
    sendReply: vi.spyOn(mail, 'sendReply'),
    markAsHandled: vi.spyOn(mail, 'markAsHandled'),
    markAsUnhandled: vi.spyOn(mail, 'markAsUnhandled'),
    createTask:
      taskManager === 'succeed'
        ? vi.spyOn(tasks, 'createTask').mockResolvedValue()
        : vi.spyOn(tasks, 'createTask'),
    forward: vi.spyOn(mail, 'forward'),
  }
  const queue = useInboxQueue()
  queue.reset(items)
  return { queue, spies, api }
}

describe('inbox queue', () => {
  it('keeps the item when the mail action fails', async () => {
    expect.hasAssertions()

    const { queue, spies } = freshQueue()
    spies.markAsHandled.mockRejectedValueOnce(new Error('offline'))

    await expect(queue.resolve({ kind: 'handled' })).rejects.toThrow('offline')

    expect({
      current: queue.current.value?.thread.id,
      resolving: queue.resolving.value,
    }).toStrictEqual({ current: 'a', resolving: false })
  })

  it('ignores a second action while one is in flight', async () => {
    expect.hasAssertions()

    const { queue, spies } = freshQueue()
    const gate = Promise.withResolvers<undefined>()
    spies.markAsHandled.mockReturnValueOnce(gate.promise)

    const running = queue.resolve({ kind: 'handled' })

    await expect(queue.resolve({ kind: 'handled' })).resolves.toBeUndefined()

    gate.resolve(undefined)

    await expect(running).resolves.toMatchObject({ item: { thread: { id: 'a' } } })
    expect(spies.markAsHandled).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'a' }),
    )
    expect(queue.current.value?.thread.id).toBe('b')
  })

  it('sends the reply before creating its follow-up task', async () => {
    expect.hasAssertions()

    const { queue, spies } = freshQueue()

    await expect(queue.resolve(reply)).resolves.toMatchObject({ followUpFailed: false })
    expect(spies.sendReply).toHaveBeenCalledBefore(spies.createTask)
  })

  it('reports the follow-up task as failed while Todoist is not connected', async () => {
    expect.hasAssertions()

    const { queue, api } = freshQueue({ tasks: 'stub' })

    await expect(queue.resolve(reply)).resolves.toMatchObject({ followUpFailed: true })
    expect(api.replyPosts()).toHaveLength(1)
    expect(queue.current.value?.thread.id).toBe('b')
  })

  it('forwards the message and advances', async () => {
    expect.hasAssertions()

    const { queue, spies, api } = freshQueue()
    const to = participant('Jonas Weber')

    await expect(queue.resolve({ kind: 'delegate', to, note: '' })).resolves.toMatchObject({
      item: { thread: { id: 'a' } },
      followUpFailed: false,
    })
    expect(spies.forward).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'a' }),
      to,
      '',
    )
    expect(api.forwardPosts()).toStrictEqual([
      {
        accountId: items[0]?.thread.accountId,
        messageId: 'a-message',
        to: [to],
        note: '',
        markAsRead: ['a-message'],
      },
    ])
    expect(queue.current.value?.thread.id).toBe('b')
  })

  it('resolves the reply even when its follow-up task fails', async () => {
    expect.hasAssertions()

    const { queue, spies } = freshQueue()
    spies.createTask.mockRejectedValueOnce(new Error('Todoist is down'))

    await expect(queue.resolve(reply)).resolves.toMatchObject({ followUpFailed: true })
    expect(spies.sendReply).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'a' }), {
      body: 'Thursday works.',
      to: [lena],
      cc: [],
    })
    expect(queue.current.value?.thread.id).toBe('b')
  })

  it('accepts the next action while a follow-up task is still being created', async () => {
    expect.hasAssertions()

    const { queue, spies } = freshQueue()
    const todoist = Promise.withResolvers<undefined>()
    spies.createTask.mockReturnValueOnce(todoist.promise)

    const replying = queue.resolve(reply)
    await vi.waitFor(() => expect(spies.createTask).toHaveBeenCalledWith(expect.anything()))

    await expect(queue.resolve({ kind: 'handled' })).resolves.toMatchObject({
      item: { thread: { id: 'b' } },
    })

    todoist.resolve(undefined)

    await expect(replying).resolves.toMatchObject({ followUpFailed: false })
  })

  it('brings back exactly the undone item, and marks it unread again', async () => {
    expect.hasAssertions()

    const { queue, spies } = freshQueue()
    const [first] = items
    await queue.resolve({ kind: 'handled' })
    await queue.resolve({ kind: 'handled' })

    await queue.undo(first?.key ?? '')

    expect(queue.current.value?.thread.id).toBe('a')
    expect(spies.markAsUnhandled).toHaveBeenCalledExactlyOnceWith(first?.thread)

    await queue.resolve({ kind: 'handled' })

    expect(queue.current.value?.thread.id).toBe('c')
  })

  it('reverts only Mark as handled in the mailbox on undo', async () => {
    expect.hasAssertions()

    const { queue, spies } = freshQueue()
    const [first] = items
    await queue.resolve({ kind: 'task', task: { title: 'Follow up' } })

    await queue.undo(first?.key ?? '')

    expect(queue.current.value?.thread.id).toBe('a')
    expect(spies.markAsUnhandled).not.toHaveBeenCalled()
  })

  it('does not bring back an item that a refill in flight still lists', async () => {
    expect.hasAssertions()

    const { queue, api } = freshQueue()
    const gate = Promise.withResolvers<QueueItem[]>()
    api.inbox.answer = () => gate.promise
    const refilling = queue.refill()
    await vi.waitFor(() => expect(api.inboxLimits()).toStrictEqual([String(REFILL_PAGE)]))

    await queue.resolve({ kind: 'handled' })
    gate.resolve(items)
    await refilling

    expect(queue.current.value?.thread.id).toBe('b')
  })

  it('leaves the queue reset when a background refill left for sign-in while an action ran', async () => {
    expect.hasAssertions()

    const { queue, spies, api } = freshQueue()
    const gate = Promise.withResolvers<undefined>()
    spies.markAsHandled.mockReturnValueOnce(gate.promise)
    const resolving = queue.resolve({ kind: 'handled' })
    api.inbox.answer = fakeInbox.reconnectResponse
    await queue.refill()

    gate.resolve(undefined)

    // Nothing follows the action: no check before Inbox zero on the reset queue, which the next visit loads afresh
    await expect(resolving).resolves.toBeUndefined()
    expect(queue.status.value).toBe('idle')
  })

  it('leaves nothing of the inbox behind when a refill lands after leaving for sign-in', async () => {
    expect.hasAssertions()

    const { queue, api } = freshQueue()
    const gate = Promise.withResolvers<QueueItem[]>()
    api.inbox.answer = () => gate.promise
    const refilling = queue.refill()
    await vi.waitFor(() => expect(api.inboxLimits()).toStrictEqual([String(REFILL_PAGE)]))
    api.read.answer = fakeInbox.signedOutResponse

    // The session ended: the action leaves for sign-in, which clears the queue
    await expect(queue.resolve({ kind: 'handled' })).resolves.toBeUndefined()

    gate.resolve(items)

    const refilled = await refilling

    expect({ refilled, current: queue.current.value }).toStrictEqual({
      refilled: false,
      current: undefined,
    })
  })

  it('refills in the background when two items are left', async () => {
    expect.hasAssertions()

    const { queue, api } = freshQueue()
    const newMail = queueItem({ id: 'd' })
    api.inbox.answer = () => [...items, newMail]

    await queue.resolve({ kind: 'handled' })

    await vi.waitFor(() =>
      expect(
        queue.current.value && [queue.current.value.thread.id, api.inboxLimits()],
      ).toStrictEqual(['b', [String(REFILL_PAGE)]]),
    )
    await queue.resolve({ kind: 'handled' })
    await queue.resolve({ kind: 'handled' })

    expect(queue.current.value?.thread.id).toBe('d')
  })
})
