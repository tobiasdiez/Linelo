import type { Judge, RankingContext } from '../ranking/types'
import type { Mailbox } from '../mail/types'
import createAddressKey from '../ranking/address-key'
import createJudges from '../ranking/judges'
import db from './db'
import mail from './mail'

/*
 * The ranking wired from the environment (see `server/ranking`): the database, the key for
 * addresses (derived from BETTER_AUTH_SECRET), the judges and the clock. TYPESAFE_API_KEY
 * is checked when the server starts (`server/plugins/ranking.ts`); the queue and the
 * recording of resolutions never need it.
 */

function now(): Date {
  return new Date()
}

function log(message: string, details: unknown): void {
  console.info(message, details)
}

const key = createAddressKey(process.env.BETTER_AUTH_SECRET)

/** The judges, built on the first sync. */
const judges: { judgeFor?: ReturnType<typeof createJudges>['judgeFor'] } = {}

/** Jev with TYPESAFE_API_KEY (JEV_MODEL overrides the pinned model), the canned judge for the demo mailbox, or the rules alone. */
function judgeFor(mailbox: Mailbox): Judge | undefined {
  judges.judgeFor ??= createJudges({
    apiKey: process.env.TYPESAFE_API_KEY || undefined,
    model: process.env.JEV_MODEL || undefined,
    fetch: globalThis.fetch,
    development: import.meta.dev,
  }).judgeFor
  return judges.judgeFor(mailbox)
}

/**
 * The ranking context of the user's request: their mailboxes, with a line on what the judge
 * read in each sync step and, in development, each queue item's score and factors.
 */
async function contextOf(userId: string): Promise<RankingContext> {
  const { mailboxes } = await mail.contextOf(userId)
  return { db, mailboxes, key, judgeFor, now, log, trace: import.meta.dev ? log : undefined }
}

const ranking = { contextOf }

export default ranking
