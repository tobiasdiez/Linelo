import type { Participant } from '../api/inbox'
import emailAddress from './email-address'
import participants from './participants'
import { z } from 'zod'

/** More than any thread shows at once; keeps a single request bounded. */
const MAX_MESSAGE_IDS = 100
/** Something other than whitespace. */
const NOT_BLANK = /\S/u

/** A string with something in it. */
const nonEmptyString = z.string().min(1)

/** Text of at most `max` characters; with `required`, not only whitespace. */
function text(max: number, { required = false } = {}): z.ZodString {
  const bounded = z.string().max(max)
  return required ? bounded.regex(NOT_BLANK, 'Must not be blank') : bounded
}

/** Message ids, at least `min` and at most 100. */
function messageIds({ min = 0 } = {}): z.ZodType<string[]> {
  return z.array(nonEmptyString).min(min).max(MAX_MESSAGE_IDS)
}

/** A name and an address mail can be sent to; nothing else. */
const participant: z.ZodType<Participant> = z.strictObject({
  name: z.string().max(participants.maxNameLength),
  email: z.string().refine(emailAddress.isPlausible, 'Not an email address'),
})

/** The pieces the request schemas of the API are built from (`readValidatedBody` takes their `parse`). */
const schemas = { nonEmptyString, text, messageIds, participant }

export default schemas
