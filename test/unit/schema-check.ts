import type { z } from 'zod'

/** The first issue a schema found with the value; the value when it found none. */
function firstIssue<Value>(
  schema: z.ZodType<Value>,
  value: unknown,
): { value: Value } | { issue: z.core.$ZodIssue } {
  const result = schema.safeParse(value)
  if (result.success) {
    return { value: result.data }
  }
  const [issue] = result.error.issues
  if (!issue) {
    throw new Error('Refused without an issue')
  }
  return { issue }
}

/**
 * What a request schema makes of a value: the value, or the field its first issue is
 * about (a field it should not have, or one that does not fit); `request` for the whole.
 */
function fieldOf<Value>(
  schema: z.ZodType<Value>,
  value: unknown,
): { value: Value } | { field: string } {
  const checked = firstIssue(schema, value)
  if ('value' in checked) {
    return checked
  }
  const { issue } = checked
  const [unexpected = 'request'] = issue.code === 'unrecognized_keys' ? issue.keys : []
  const [field = unexpected] = issue.path
  return { field: String(field) }
}

/** What a request schema makes of a value: the value, or what its first issue says. */
function messageOf<Value>(schema: z.ZodType<Value>, value: unknown): Value | string {
  const checked = firstIssue(schema, value)
  return 'value' in checked ? checked.value : checked.issue.message
}

const schemaCheck = { fieldOf, messageOf }

export default schemaCheck
