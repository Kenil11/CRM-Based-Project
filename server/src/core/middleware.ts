import type { MiddlewareHandler } from 'hono'
import { randomUUID } from 'node:crypto'
import { env } from '../config/env.js'
import { AppError } from './errors.js'
import { logger } from './logger.js'
import type { AppBindings } from './types.js'

export const requestContext: MiddlewareHandler<AppBindings> = async (c, next) => {
  const requestId = c.req.header('x-request-id')?.slice(0, 100) || randomUUID()
  c.set('requestId', requestId); c.header('X-Request-Id', requestId)
  const started = performance.now()
  await next()
  logger.info('request', { requestId, method: c.req.method, route: c.req.path, status: c.res.status, durationMs: Math.round(performance.now() - started), userId: c.get('user')?.id })
}

export const securityHeaders: MiddlewareHandler = async (c, next) => {
  await next()
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('X-Frame-Options', 'SAMEORIGIN')
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'self'")
}

export const cors: MiddlewareHandler = async (c, next) => {
  const origin = c.req.header('origin')
  if (origin && env.corsOrigins.includes(origin)) {
    c.header('Access-Control-Allow-Origin', origin)
    c.header('Access-Control-Allow-Credentials', 'true')
    c.header('Vary', 'Origin')
  }
  if (c.req.method === 'OPTIONS') {
    c.header('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS')
    c.header('Access-Control-Allow-Headers', 'Content-Type,X-CSRF-Token,If-Match,X-Request-Id')
    return c.body(null, 204)
  }
  await next()
}

export const bodyLimit: MiddlewareHandler = async (c, next) => {
  const raw = c.req.header('content-length')
  if (raw && Number(raw) > 1024 * 1024) throw new AppError('PAYLOAD_TOO_LARGE', 'JSON request bodies are limited to 1 MiB.')
  await next()
}
