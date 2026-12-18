import { z } from 'zod'
import { AppError } from './errors.js'

const objectIdPattern = /^[a-f\d]{24}$/i

export type CursorPayload = { id: string; value?: string | number | null; offset?: number; signature?: string }

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload)).toString('base64url')
}

export function decodeCursor(cursor?: string, signature?: string): CursorPayload | null {
  if (!cursor) return null
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as CursorPayload
    if (!parsed.id || (signature && parsed.signature !== signature)) throw new Error('mismatch')
    return parsed
  } catch {
    throw new AppError('VALIDATION_ERROR', 'The pagination cursor is invalid for this query.')
  }
}

export function decodeObjectIdCursor(cursor?: string, signature?: string): CursorPayload | null {
  const parsed = decodeCursor(cursor, signature)
  if (!parsed) return null
  if (!z.string().regex(objectIdPattern).safeParse(parsed.id).success) {
    throw new AppError('VALIDATION_ERROR', 'The pagination cursor is invalid for this query.')
  }
  return parsed
}

export function pageInfo<T extends { id: string }>(items: T[], requestedLimit: number, cursorFor: (item: T) => CursorPayload) {
  const hasNextPage = items.length > requestedLimit
  const visible = hasNextPage ? items.slice(0, requestedLimit) : items
  const last = visible.at(-1)
  return { items: visible, pageInfo: { nextCursor: hasNextPage && last ? encodeCursor(cursorFor(last)) : null, hasNextPage } }
}
