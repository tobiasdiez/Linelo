import * as schema from '#server/db/schema'
import { describe, expect, it, vi } from 'vite-plus/test'
import type { TokenSource } from '#server/accounts/types'
import calendarFakes from '../../calendar-fakes'
import connections from '#server/accounts/connections'
import createMicrosoftProvider from '#server/mail/providers/microsoft'
import mailFakes from '../../mail-fakes'
import testDatabase from '../../test-database'

type Account = typeof schema.accounts.$inferInsert

const { loadMailboxes, loadCalendarAccounts } = connections

/** A database with Mara, her accounts as given, and another user's mailbox. */
async function setup(accountsOf: (userId: string) => Account[]) {
  const database = await testDatabase()
  const [mara, other] = await database.db
    .insert(schema.users)
    .values([
      { email: 'mara@northwind.co', displayName: 'Mara Lindqvist' },
      { email: 'jonas@northwind.co', displayName: 'Jonas Weber' },
    ])
    .returning()
  if (!mara || !other) {
    throw new Error('Users were not created')
  }
  await database.db.insert(schema.accounts).values([
    ...accountsOf(mara.id),
    {
      userId: other.id,
      providerId: 'microsoft',
      accountId: 'jonas',
      scope: 'Mail.ReadWrite,Mail.Send',
    },
  ])
  const tokens: TokenSource = {
    accessToken: vi.fn<TokenSource['accessToken']>(async (_, { force }) =>
      force ? 'refreshed' : 'stored',
    ),
  }
  const dependencies = { db: database.db, providers: { microsoft: mailFakes.provider() }, tokens }
  return { dependencies, userId: mara.id, tokens }
}

describe('connected accounts', () => {
  it('needs permission to send mail for a Microsoft account to be a mailbox', async () => {
    expect.hasAssertions()
    const { dependencies, userId } = await setup(id => [
      {
        userId: id,
        providerId: 'microsoft',
        accountId: 'mara-before-sending',
        scope: 'openid,email,offline_access,User.Read,Mail.ReadWrite',
        mailboxAddress: 'mara@old.example',
      },
      {
        userId: id,
        providerId: 'microsoft',
        accountId: 'mara',
        scope: 'openid,email,offline_access,User.Read,Mail.ReadWrite,Mail.Send',
        mailboxAddress: 'mara@work.example',
      },
    ])
    // The real adapter, so this follows what Microsoft mailboxes need
    const providers = { microsoft: createMicrosoftProvider({ fetch: vi.fn<typeof fetch>() }) }

    const mailboxes = await loadMailboxes({ ...dependencies, providers }, userId)

    expect(mailboxes.map(({ connection }) => connection.account.address.email)).toStrictEqual([
      'mara@work.example',
    ])
  })

  it("lists the user's accounts that were granted the provider's mail scopes", async () => {
    expect.hasAssertions()
    const { dependencies, userId } = await setup(id => [
      {
        userId: id,
        providerId: 'microsoft',
        accountId: 'mara-work',
        scope:
          'openid,email,offline_access,User.Read,https://graph.microsoft.com/mail.readwrite,https://graph.microsoft.com/mail.send',
        mailboxAddress: 'mara@work.example',
        mailboxName: 'Mara (work)',
      },
      {
        userId: id,
        providerId: 'microsoft',
        accountId: 'mara-sign-in-only',
        scope: 'openid,email',
      },
      {
        userId: id,
        providerId: 'todoist',
        accountId: 'mara-tasks',
        scope: 'Mail.ReadWrite,Mail.Send',
      },
    ])

    const mailboxes = await loadMailboxes(dependencies, userId)

    expect(
      mailboxes.map(({ providerId, connection }) => [providerId, connection.account.address]),
    ).toStrictEqual([['microsoft', { name: 'Mara (work)', email: 'mara@work.example' }]])
  })

  it('falls back to the user for an account without mailbox details', async () => {
    expect.hasAssertions()
    const { dependencies, userId } = await setup(id => [
      { userId: id, providerId: 'microsoft', accountId: 'mara', scope: 'Mail.ReadWrite Mail.Send' },
    ])

    const [mailbox] = await loadMailboxes(dependencies, userId)

    expect(mailbox?.connection.account.address).toStrictEqual({
      name: 'Mara Lindqvist',
      email: 'mara@northwind.co',
    })
  })

  it('gets the tokens of the account, refreshed when asked', async () => {
    expect.hasAssertions()
    const { dependencies, userId, tokens } = await setup(id => [
      { userId: id, providerId: 'microsoft', accountId: 'mara', scope: 'Mail.ReadWrite Mail.Send' },
    ])
    const [mailbox] = await loadMailboxes(dependencies, userId)
    const account = { id: mailbox?.connection.account.id, userId }

    const seen = [
      await mailbox?.connection.accessToken(),
      await mailbox?.connection.accessToken({ force: true }),
    ]

    expect(seen).toStrictEqual(['stored', 'refreshed'])
    expect(vi.mocked(tokens.accessToken).mock.calls).toStrictEqual([
      [account, { force: false }],
      [account, { force: true }],
    ])
  })

  it('lists every account with a calendar adapter, whatever scopes were stored', async () => {
    expect.hasAssertions()
    const { dependencies, userId } = await setup(id => [
      // Consented to calendar access after its scopes were stored, which Better Auth does not rewrite
      { userId: id, providerId: 'microsoft', accountId: 'mara', scope: 'openid,Mail.ReadWrite' },
      { userId: id, providerId: 'todoist', accountId: 'mara-tasks', scope: 'data:read' },
    ])
    const calendar = calendarFakes.fakeProvider().provider

    const accounts = await loadCalendarAccounts(
      { ...dependencies, providers: { microsoft: calendar } },
      userId,
    )

    expect(
      accounts.map(({ providerId, provider, connection }) => [
        providerId,
        provider,
        connection.account.address,
      ]),
    ).toStrictEqual([
      ['microsoft', calendar, { name: 'Mara Lindqvist', email: 'mara@northwind.co' }],
    ])
    await expect(accounts[0]?.connection.accessToken()).resolves.toBe('stored')
  })
})
