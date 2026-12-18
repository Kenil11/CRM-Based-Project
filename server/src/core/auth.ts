import type { Context, MiddlewareHandler } from 'hono'
import { SignJWT, jwtVerify } from 'jose'
import { parse, serialize } from 'cookie'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { env } from '../config/env.js'
import { User } from '../models/user.js'
import { AppError } from './errors.js'
import type { AppBindings, AuthUser, Role } from './types.js'

const secret = new TextEncoder().encode(env.JWT_SECRET)
export const SESSION_COOKIE = 'northstar_session'
const CSRF_COOKIE = 'northstar_csrf'

function cookieOptions(maxAge?: number) {
  return { httpOnly: true, sameSite: 'lax' as const, secure: env.NODE_ENV === 'production', path: '/', ...(maxAge !== undefined ? { maxAge } : {}) }
}

export async function createSession(user: AuthUser) {
  return new SignJWT({ role: user.role, tokenVersion: user.tokenVersion }).setProtectedHeader({ alg: 'HS256' }).setSubject(user.id).setIssuedAt().setExpirationTime('8h').sign(secret)
}

export function setSessionCookie(c: Context, token: string) {
  c.header('Set-Cookie', serialize(SESSION_COOKIE, token, cookieOptions(8 * 60 * 60)), { append: true })
}
export function clearSessionCookie(c: Context) {
  c.header('Set-Cookie', serialize(SESSION_COOKIE, '', cookieOptions(0)), { append: true })
}

export async function verifySessionCookie(cookieHeader?: string | null): Promise<AuthUser | null> {
  const token = parse(cookieHeader || '')[SESSION_COOKIE]
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] })
    if (!payload.sub) return null
    const user = await User.findById(payload.sub).lean()
    if (!user || !user.isActive) return null
    if (Number(user.tokenVersion) !== Number(payload.tokenVersion)) return null
    return { id: String(user._id), email: user.email, displayName: user.displayName, role: user.role as Role, avatarUrl: user.avatarUrl ?? null, isActive: user.isActive, tokenVersion: user.tokenVersion }
  } catch { return null }
}

export const resolveUser: MiddlewareHandler<AppBindings> = async (c, next) => {
  c.set('user', await verifySessionCookie(c.req.header('cookie')))
  await next()
}

export const requireAuth: MiddlewareHandler<AppBindings> = async (c, next) => {
  if (!c.get('user')) throw new AppError('AUTH_REQUIRED', 'Authentication is required.')
  await next()
}

export function requireRole(...roles: Role[]): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const user = c.get('user')
    if (!user) throw new AppError('AUTH_REQUIRED', 'Authentication is required.')
    if (!roles.includes(user.role)) throw new AppError('FORBIDDEN', 'You do not have permission to perform this action.')
    await next()
  }
}

function csrfDigest(seed: string) { return createHash('sha256').update(`${seed}:${Buffer.from(secret).toString('base64url')}`).digest('base64url') }

export function issueCsrf(c: Context) {
  const seed = randomBytes(24).toString('base64url')
  const token = `${seed}.${csrfDigest(seed)}`
  c.header('Set-Cookie', serialize(CSRF_COOKIE, seed, { httpOnly: false, sameSite: 'lax', secure: env.NODE_ENV === 'production', path: '/', maxAge: 8 * 60 * 60 }), { append: true })
  c.header('Cache-Control', 'no-store')
  return token
}

export const csrfProtection: MiddlewareHandler<AppBindings> = async (c, next) => {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(c.req.method)) return next()
  const origin = c.req.header('origin')
  if (origin && !env.corsOrigins.includes(origin)) throw new AppError('CSRF_INVALID', 'The request origin is not allowed.')
  // Login obtains a fresh CSRF cookie and is deliberately usable before authentication.
  if (c.req.path.endsWith('/auth/login')) return next()
  // CSRF applies to ambient cookie-authenticated requests. Without a session
  // cookie, object-level middleware should return the ordinary 401 response.
  if (!parse(c.req.header('cookie') || '')[SESSION_COOKIE] && !c.req.path.endsWith('/auth/logout')) return next()
  const header = c.req.header('x-csrf-token')
  const seed = parse(c.req.header('cookie') || '')[CSRF_COOKIE]
  if (!header || !seed) throw new AppError('CSRF_INVALID', 'A valid CSRF token is required.')
  const expected = `${seed}.${csrfDigest(seed)}`
  const a = Buffer.from(header); const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new AppError('CSRF_INVALID', 'A valid CSRF token is required.')
  await next()
}

export function safeUser(user: any) {
  return { id: String(user._id ?? user.id), email: user.email, displayName: user.displayName, role: user.role, avatarUrl: user.avatarUrl ?? null, isActive: Boolean(user.isActive) }
}
