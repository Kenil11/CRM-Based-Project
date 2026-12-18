import { serve } from '@hono/node-server'
import { env } from './config/env.js'
import { app } from './app.js'
import { connectDatabase, disconnectDatabase } from './models/database.js'
import { logger } from './core/logger.js'
import { attachCollaboration } from './collaboration/server.js'
import { attachTyping } from './collaboration/typing/server.js'

if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required. Add it to server/.env before starting the server.')

await connectDatabase(env.MONGODB_URI)
const httpServer = serve({ fetch: app.fetch, port: env.PORT })
const collaboration = attachCollaboration(httpServer as import('node:http').Server)
const typing = attachTyping(httpServer as import('node:http').Server)
logger.info('server started', { port: env.PORT, environment: env.NODE_ENV })

let stopping = false
async function shutdown(signal: string) {
  if (stopping) return; stopping = true
  logger.info('server shutting down', { signal })
  const deadline = setTimeout(() => process.exit(1), 10_000); deadline.unref()
  const closed = new Promise<void>((resolve) => httpServer.close(() => resolve()))
  await Promise.all([closed, typing.close(), collaboration.close()])
  await disconnectDatabase()
  clearTimeout(deadline)
  logger.info('server stopped'); process.exit(0)
}
process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
