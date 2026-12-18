import type { Context } from 'hono'
import { z, type ZodType } from 'zod'
import { AppError } from './errors.js'

function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) {
    const fieldErrors: Record<string, string[]> = {}
    for (const issue of result.error.issues) {
      const key = issue.path.join('.') || '_root'
      fieldErrors[key] = [...(fieldErrors[key] || []), issue.message]
    }
    throw new AppError('VALIDATION_ERROR', 'One or more fields are invalid.', { fieldErrors })
  }
  return result.data
}

export async function body<T>(c: Context, schema: ZodType<T>) {
  let value: unknown
  try { value = await c.req.json() } catch { throw new AppError('VALIDATION_ERROR', 'Request body must be valid JSON.') }
  return parse(schema, value)
}
export async function emptyBody(c: Context) {
  const text = await c.req.text()
  if (!text.trim()) return
  let value: unknown
  try { value = JSON.parse(text) } catch { throw new AppError('VALIDATION_ERROR', 'Request body must be empty or a JSON object.') }
  parse(z.object({}).strict(), value)
}
export const query = <T>(c: Context, schema: ZodType<T>) => parse(schema, c.req.query())
export const params = <T>(c: Context, schema: ZodType<T>) => parse(schema, c.req.param())
