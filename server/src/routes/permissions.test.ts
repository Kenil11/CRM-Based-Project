import { describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { documentRoutes } from './documents.js'
import { noteRoutes } from './notes.js'
import { errorResponse } from '../core/errors.js'
import type { AppBindings, AuthUser } from '../core/types.js'

const viewer: AuthUser = { id: '507f1f77bcf86cd799439011', email: 'viewer@test', displayName: 'Viewer', role: 'viewer', avatarUrl: null, isActive: true, tokenVersion: 0 }
const editor: AuthUser = { ...viewer, id: '507f1f77bcf86cd799439012', email: 'editor@test', displayName: 'Editor', role: 'editor' }

function routeApp(route: typeof documentRoutes | typeof noteRoutes, actor = viewer) {
  const app = new Hono<AppBindings>()
  app.use('*', async (c, next) => { c.set('requestId', 'test'); c.set('user', actor); await next() })
  app.route('/', route as never); app.onError((error, c) => errorResponse(c, error)); return app
}

describe('route-level role enforcement', () => {
  it('forbids a company Viewer from creating documents', async () => {
    const response = await routeApp(documentRoutes).request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(response.status).toBe(403); expect(await response.json()).toMatchObject({ error: { code: 'FORBIDDEN' } })
  })
  it('forbids a company Viewer from creating notes', async () => {
    const response = await routeApp(noteRoutes).request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(response.status).toBe(403); expect(await response.json()).toMatchObject({ error: { code: 'FORBIDDEN' } })
  })
  it('lets an Editor reach document input validation rather than the Viewer gate', async () => {
    const response = await routeApp(documentRoutes, editor).request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: '' }) })
    expect(response.status).toBe(400); expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } })
  })
  it('lets an Editor reach note input validation rather than the Viewer gate', async () => {
    const response = await routeApp(noteRoutes, editor).request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ color: 'black' }) })
    expect(response.status).toBe(400); expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } })
  })
})
