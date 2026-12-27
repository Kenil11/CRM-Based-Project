import { describe, expect, it } from 'vitest'
import { createApp } from './app.js'

describe('HTTP integration surface', () => {
  const app = createApp()
  it('reports degraded health when Mongo is not connected', async () => {
    const response = await app.request('/health'); expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ status: 'degraded', checks: { database: 'unavailable' } })
  })
  it('issues a no-store CSRF token', async () => {
    const response = await app.request('/api/v1/auth/csrf'); expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store'); expect(await response.json()).toHaveProperty('csrfToken')
  })
  it('returns a structured 401 for protected route families', async () => {
    for (const path of ['/api/v1/users', '/api/v1/directory/users?search=a', '/api/v1/documents', '/api/v1/whiteboards', '/api/v1/notes', '/api/v1/spreadsheets', '/api/v1/calendar/events', '/api/v1/dashboard', '/api/v1/search?q=a', '/api/v1/notifications']) {
      const response = await app.request(path); expect(response.status, path).toBe(401)
      expect(await response.json()).toMatchObject({ error: { code: 'AUTH_REQUIRED' } })
    }
  })
  it('mounts every protected route family before authorization', async () => {
    const id = '507f1f77bcf86cd799439011'
    const cases: Array<[string, string]> = [
      ['GET', `/api/v1/users/${id}`], ['PATCH', `/api/v1/users/${id}`], ['POST', `/api/v1/users/${id}/reset-password`],
      ['GET', `/api/v1/documents/${id}`], ['PATCH', `/api/v1/documents/${id}`], ['POST', `/api/v1/documents/${id}/duplicate`],
      ['POST', `/api/v1/documents/${id}/star`], ['DELETE', `/api/v1/documents/${id}`], ['POST', `/api/v1/documents/${id}/restore`],
      ['GET', `/api/v1/documents/${id}/shares`], ['POST', `/api/v1/documents/${id}/shares`], ['PATCH', `/api/v1/documents/${id}/shares/${id}`], ['DELETE', `/api/v1/documents/${id}/shares/${id}`],
      ['POST', '/api/v1/uploads/sign'], ['GET', `/api/v1/documents/${id}/versions`], ['POST', `/api/v1/documents/${id}/versions`],
      ['GET', `/api/v1/documents/${id}/versions/${id}`], ['POST', `/api/v1/documents/${id}/versions/${id}/restore`], ['GET', `/api/v1/documents/${id}/export?format=pdf`],
      ['GET', `/api/v1/documents/${id}/comments`], ['POST', `/api/v1/documents/${id}/comments`], ['POST', `/api/v1/documents/${id}/comments/${id}/replies`],
      ['PATCH', `/api/v1/documents/${id}/comments/${id}/messages/${id}`], ['DELETE', `/api/v1/documents/${id}/comments/${id}/messages/${id}`], ['POST', `/api/v1/documents/${id}/comments/${id}/resolve`],
      ['GET', `/api/v1/notes/${id}`], ['PATCH', `/api/v1/notes/${id}`], ['POST', '/api/v1/notes/reorder'], ['DELETE', `/api/v1/notes/${id}`], ['POST', `/api/v1/notes/${id}/restore`],
      ['GET', `/api/v1/notes/${id}/shares`], ['POST', `/api/v1/notes/${id}/shares`], ['PATCH', `/api/v1/notes/${id}/shares/${id}`], ['DELETE', `/api/v1/notes/${id}/shares/${id}`],
      ['GET', `/api/v1/spreadsheets/${id}`], ['PATCH', `/api/v1/spreadsheets/${id}`], ['POST', `/api/v1/spreadsheets/${id}/duplicate`], ['GET', `/api/v1/spreadsheets/${id}/export?format=csv`], ['DELETE', `/api/v1/spreadsheets/${id}`], ['POST', `/api/v1/spreadsheets/${id}/restore`],
      ['GET', `/api/v1/whiteboards/${id}`], ['PATCH', `/api/v1/whiteboards/${id}`], ['POST', `/api/v1/whiteboards/${id}/duplicate`], ['GET', `/api/v1/whiteboards/${id}/export?format=pdf`], ['DELETE', `/api/v1/whiteboards/${id}`], ['POST', `/api/v1/whiteboards/${id}/restore`],
      ['POST', '/api/v1/calendar/events'], ['PATCH', `/api/v1/calendar/events/${id}`], ['DELETE', `/api/v1/calendar/events/${id}`],
      ['PATCH', `/api/v1/notifications/${id}`], ['POST', '/api/v1/notifications/read-all'],
    ]
    for (const [method, path] of cases) {
      const response = await app.request(path, { method, headers: { 'content-type': 'application/json' }, body: ['GET', 'DELETE'].includes(method) ? undefined : '{}' })
      expect(response.status, `${method} ${path}`).toBe(401)
    }
  })
  it('validates login before any credential lookup', async () => {
    const response = await app.request('/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'bad', password: '' }) })
    expect(response.status).toBe(400); expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } })
  })
  it('does not let CSRF mask unauthenticated mutations', async () => {
    const response = await app.request('/api/v1/documents', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(response.status).toBe(401); expect(await response.json()).toMatchObject({ error: { code: 'AUTH_REQUIRED' } })
  })
  it('returns the consistent envelope for unknown routes', async () => {
    const response = await app.request('/api/v1/nope'); expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } })
  })
})
