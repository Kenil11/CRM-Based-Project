import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer } from 'ws'
import { env } from '../../config/env.js'
import { verifySessionCookie } from '../../core/auth.js'
import { collaborationEvents } from '../events.js'
import { RaceHub } from './rooms.js'

export function attachTyping(server: Server) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 })
  const hub = new RaceHub()
  const sessions = new Map<WebSocket, { userId: string; cookie: string; alive: boolean }>()
  const tick = setInterval(() => hub.tick(), 100)
  tick.unref()

  function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
    if (request.url !== '/api/v1/typing') return
    sockets.handleUpgrade(request, socket, head, client => {
      client.on('error', () => client.terminate())
      if (!request.headers.origin || !env.corsOrigins.includes(request.headers.origin)) {
        return client.close(4403, 'Origin not allowed')
      }
      const cookie = request.headers.cookie ?? ''
      // A client can send create/join immediately after its upgrade succeeds.
      const pending: unknown[] = []
      let connection: ReturnType<RaceHub['connect']> | undefined
      client.on('message', (data, binary) => {
        if (client.readyState !== WebSocket.OPEN) return
        let message: unknown = null
        if (!binary) {
          try { message = JSON.parse(data.toString()) } catch { /* validated by RaceHub */ }
        }
        if (connection) connection.receive(message)
        else if (pending.length < 8) pending.push(message)
        else client.close(4400, 'Too many pending messages')
      })
      client.once('close', () => {
        sessions.delete(client)
        connection?.disconnect()
      })
      void verifySessionCookie(cookie).then(user => {
        if (client.readyState !== WebSocket.OPEN) return
        if (!user) return client.close(4401, 'Authentication required')
        const session = { userId: user.id, cookie, alive: true }
        sessions.set(client, session)
        client.on('pong', () => { session.alive = true })
        connection = hub.connect(user, message => {
          if (client.readyState !== WebSocket.OPEN) return
          if (client.bufferedAmount > 512 * 1024) return client.terminate()
          client.send(JSON.stringify(message))
        }, code => client.close(code))
        for (const message of pending.splice(0)) connection.receive(message)
      }).catch(() => client.close(4500, 'Could not open race connection'))
    })
  }

  function revoke(userId: string) {
    for (const [client, session] of sessions) {
      if (session.userId === userId) client.close(4401, 'Session revoked')
    }
  }

  const heartbeat = setInterval(() => {
    for (const [client, session] of sessions) {
      if (!session.alive) {
        client.terminate()
        continue
      }
      session.alive = false
      client.ping()
      void verifySessionCookie(session.cookie).then(user => {
        if (!user || user.id !== session.userId) client.close(4401, 'Session expired')
      }).catch(() => client.close(4401, 'Session unavailable'))
    }
  }, 15_000)
  heartbeat.unref()
  server.on('upgrade', upgrade)
  collaborationEvents.on('userRevoked', revoke)

  return {
    async close() {
      clearInterval(tick)
      clearInterval(heartbeat)
      server.off('upgrade', upgrade)
      collaborationEvents.off('userRevoked', revoke)
      for (const client of sockets.clients) client.terminate()
      await new Promise<void>(resolve => sockets.close(() => resolve()))
      await hub.drain()
    },
  }
}
