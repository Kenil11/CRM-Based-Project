import { Hono } from 'hono'
import { mongoose } from './models/database.js'
import { errorResponse, AppError } from './core/errors.js'
import { bodyLimit, cors, requestContext, securityHeaders } from './core/middleware.js'
import { csrfProtection, requireAuth, requireRole, resolveUser } from './core/auth.js'
import type { AppBindings } from './core/types.js'
import { authRoutes } from './routes/auth.js'
import { directoryRoutes, userRoutes } from './routes/users.js'
import { documentRoutes } from './routes/documents.js'
import { noteRoutes } from './routes/notes.js'
import { spreadsheetRoutes } from './routes/spreadsheets.js'
import { whiteboardRoutes } from './routes/whiteboards.js'
import { commentRoutes } from './routes/comments.js'
import { versionRoutes } from './routes/versions.js'
import { workspaceRoutes } from './routes/workspace.js'
import { calendarRoutes } from './routes/calendar.js'
import { uploadRoutes } from './routes/uploads.js'
import { typingRoutes } from './routes/typing.js'

export function createApp() {
  const app = new Hono<AppBindings>()
  app.use('*', requestContext)
  app.use('*', securityHeaders)
  app.use('*', cors)
  app.use('*', bodyLimit)

  app.get('/health', (c) => {
    const connected = mongoose.connection.readyState === 1
    return c.json({ status: connected ? 'ok' : 'degraded', version: '1.0.0', uptimeSeconds: Math.floor(process.uptime()), checks: { database: connected ? 'ok' : 'unavailable' } }, connected ? 200 : 503)
  })

  const api = new Hono<AppBindings>()
  api.use('*', resolveUser)
  api.use('*', csrfProtection)
  api.route('/auth', authRoutes)

  api.use('/users', requireAuth, requireRole('admin'))
  api.use('/users/*', requireAuth, requireRole('admin'))
  api.route('/users', userRoutes)
  api.use('/directory/*', requireAuth)
  api.route('/directory', directoryRoutes)

  for (const path of ['/documents', '/documents/*', '/whiteboards', '/whiteboards/*', '/notes', '/notes/*', '/spreadsheets', '/spreadsheets/*', '/calendar/*', '/dashboard', '/search', '/notifications', '/notifications/*', '/uploads/*']) api.use(path, requireAuth)
  api.route('/documents', documentRoutes)
  api.route('/documents', commentRoutes)
  api.route('/documents', versionRoutes)
  api.route('/whiteboards', whiteboardRoutes)
  api.route('/notes', noteRoutes)
  api.route('/spreadsheets', spreadsheetRoutes)
  api.route('/calendar', calendarRoutes)
  api.route('/', workspaceRoutes)
  api.route('/uploads', uploadRoutes)
  api.use('/typing/*', requireAuth)
  api.route('/typing', typingRoutes)

  api.notFound(() => { throw new AppError('NOT_FOUND', 'The requested API route was not found.') })
  app.route('/api/v1', api)
  app.notFound(() => { throw new AppError('NOT_FOUND', 'The requested route was not found.') })
  app.onError((error, c) => errorResponse(c, error))
  return app
}

export const app = createApp()
