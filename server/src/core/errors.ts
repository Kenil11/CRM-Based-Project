import type { Context } from 'hono'
import { ZodError } from 'zod'

export type ErrorCode = 'VALIDATION_ERROR' | 'AUTH_REQUIRED' | 'INVALID_CREDENTIALS' | 'ACCOUNT_DISABLED' | 'CSRF_INVALID' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT' | 'LAST_ADMIN' | 'RATE_LIMITED' | 'PAYLOAD_TOO_LARGE' | 'UNSUPPORTED_MEDIA_TYPE' | 'EXPORT_FAILED' | 'INTERNAL_ERROR' | 'SERVICE_UNAVAILABLE'

const statusByCode: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400, AUTH_REQUIRED: 401, INVALID_CREDENTIALS: 401,
  ACCOUNT_DISABLED: 403, CSRF_INVALID: 403, FORBIDDEN: 403, NOT_FOUND: 404,
  CONFLICT: 409, LAST_ADMIN: 409, RATE_LIMITED: 429, PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415, EXPORT_FAILED: 500, INTERNAL_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
}

export class AppError extends Error {
  readonly status: number
  constructor(readonly code: ErrorCode, message: string, readonly details?: unknown, status?: number) {
    super(message)
    this.status = status ?? statusByCode[code]
  }
}

export function errorResponse(c: Context<any>, error: unknown) {
  const requestId = c.get('requestId') as string | undefined
  if (error instanceof AppError) {
    if (error.code === 'RATE_LIMITED' && typeof error.details === 'object' && error.details && 'retryAfter' in error.details) {
      c.header('Retry-After', String((error.details as { retryAfter: number }).retryAfter))
    }
    return c.json({ error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}), ...(requestId ? { requestId } : {}) } }, error.status as never)
  }
  if (error instanceof ZodError) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: 'One or more fields are invalid.', details: { fieldErrors: error.flatten().fieldErrors }, ...(requestId ? { requestId } : {}) } }, 400)
  }
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.', ...(requestId ? { requestId } : {}) } }, 500)
}

export const notFound = (message = 'The requested resource was not found.') => new AppError('NOT_FOUND', message)
export const forbidden = (message = 'You do not have permission to perform this action.') => new AppError('FORBIDDEN', message)
