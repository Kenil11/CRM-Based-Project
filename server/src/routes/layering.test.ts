import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { errorResponse } from '../core/errors.js'
import type { AppBindings, AuthUser } from '../core/types.js'
import { documentRoutes } from './documents.js'
import { noteRoutes } from './notes.js'

const editor: AuthUser = {
  id: '507f1f77bcf86cd799439012',
  email: 'editor@test',
  displayName: 'Editor',
  role: 'editor',
  avatarUrl: null,
  isActive: true,
  tokenVersion: 0,
}

function testApp(route: typeof documentRoutes | typeof noteRoutes) {
  const app = new Hono<AppBindings>()
  app.use('*', async (c, next) => { c.set('requestId', 'test'); c.set('user', editor); await next() })
  app.route('/', route as never)
  app.onError((error, c) => errorResponse(c, error))
  return app
}

describe('layered route architecture and query validation', () => {
  it('keeps direct Mongoose model imports out of HTTP route handlers', () => {
    const routesDir = new URL('./', import.meta.url).pathname
    const routeFiles = readdirSync(routesDir).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    expect(routeFiles.length).toBeGreaterThanOrEqual(8)

    for (const file of routeFiles) {
      const content = readFileSync(join(routesDir, file), 'utf8')
      expect(content, `${file} should not import models directly`).not.toMatch(/from\s+['"][^'"]*models\//)
      expect(content, `${file} should not import mongoose directly`).not.toMatch(/from\s+['"]mongoose['"]/)
    }
  })

  it('rejects malformed pagination cursors with VALIDATION_ERROR', async () => {
    const docsRes = await testApp(documentRoutes).request('/?cursor=bad-cursor')
    expect(docsRes.status).toBe(400)
    expect(await docsRes.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } })

    const notesRes = await testApp(noteRoutes).request('/?cursor=bad-cursor')
    expect(notesRes.status).toBe(400)
    expect(await notesRes.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } })
  })

  it('rejects invalid note color filters with VALIDATION_ERROR', async () => {
    const response = await testApp(noteRoutes).request('/?colors=neon')
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } })
  })
})
