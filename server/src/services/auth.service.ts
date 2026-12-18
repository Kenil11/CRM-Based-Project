import { compare } from 'bcryptjs'
import { User } from '../models/user.js'
import { createSession, safeUser } from '../core/auth.js'
import { AppError } from '../core/errors.js'

const attempts = new Map<string, { count: number; resetsAt: number }>()
const WINDOW_MS = 15 * 60_000

export async function loginWithPassword(email: string, password: string, clientIp = 'local') {
  const normalized = email.toLowerCase()
  const key = `${clientIp}:${normalized}`
  const now = Date.now()
  const current = attempts.get(key)

  if (current && current.resetsAt > now && current.count >= 5) {
    throw new AppError('RATE_LIMITED', 'Too many login attempts. Try again later.', {
      retryAfter: Math.ceil((current.resetsAt - now) / 1000),
    })
  }

  const user = await User.findOne({ email: normalized }).select('+passwordHash')
  const valid = user ? await compare(password, user.passwordHash) : false

  if (!user || !valid) {
    const activeWindow = current && current.resetsAt > now
    attempts.set(key, {
      count: activeWindow ? current.count + 1 : 1,
      resetsAt: activeWindow ? current.resetsAt : now + WINDOW_MS,
    })
    throw new AppError('INVALID_CREDENTIALS', 'The email or password is incorrect.')
  }

  if (!user.isActive) {
    throw new AppError('ACCOUNT_DISABLED', 'This account is disabled.')
  }

  attempts.delete(key)
  user.lastLoginAt = new Date()
  await user.save()

  const profile = safeUser(user.toObject())
  const sessionToken = await createSession({ ...profile, tokenVersion: user.tokenVersion })
  return { user: profile, sessionToken }
}
