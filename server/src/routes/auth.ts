import { Hono } from 'hono'
import { z } from 'zod'
import { clearSessionCookie, issueCsrf, safeUser, setSessionCookie } from '../core/auth.js'
import { AppError } from '../core/errors.js'
import { passwordSchema } from '../core/schemas.js'
import type { AppBindings } from '../core/types.js'
import { body, emptyBody } from '../core/validation.js'
import { loginWithPassword } from '../services/auth.service.js'
import { registerMember } from '../services/invitations.service.js'

const loginBodySchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(200),
}).strict()

const registrationSchema = loginBodySchema.extend({
  displayName: z.string().trim().min(1).max(100),
  inviteCode: z.string().trim().min(1).max(64),
  password: passwordSchema,
})

export const authRoutes = new Hono<AppBindings>()

authRoutes.get('/csrf', (c) => c.json({ csrfToken: issueCsrf(c) }))

authRoutes.post('/register', async (c) => {
  const input = await body(c, registrationSchema)
  const { user, sessionToken } = await registerMember(input)
  setSessionCookie(c, sessionToken)
  return c.json({ user }, 201)
})

authRoutes.post('/login', async (c) => {
  const input = await body(c, loginBodySchema)
  const clientIp = c.req.header('x-forwarded-for')?.split(',')[0] || 'local'
  const { user, sessionToken } = await loginWithPassword(input.email, input.password, clientIp)
  setSessionCookie(c, sessionToken)
  return c.json({ user })
})

authRoutes.post('/logout', async (c) => {
  await emptyBody(c)
  clearSessionCookie(c)
  return c.body(null, 204)
})

authRoutes.get('/me', (c) => {
  const user = c.get('user')
  if (!user) throw new AppError('AUTH_REQUIRED', 'Authentication is required.')
  return c.json({ user: safeUser(user) })
})
