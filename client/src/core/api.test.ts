import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, resetCsrfForTests } from './api'

describe('API transport', () => {
  beforeEach(() => { resetCsrfForTests(); vi.restoreAllMocks() })
  it('attaches credentials and a CSRF token to mutations', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: 'csrf-123' }), { status: 200, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ document: { id: '1' } }), { status: 201, headers: { 'content-type': 'application/json' } }))
    await api('/documents', { method: 'POST', body: {} })
    const request = fetchMock.mock.calls[1]
    expect(request[1]?.credentials).toBe('include')
    expect(new Headers(request[1]?.headers).get('X-CSRF-Token')).toBe('csrf-123')
  })
  it('normalizes the server error envelope', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'FORBIDDEN', message: 'No access.' } }), { status: 403, headers: { 'content-type': 'application/json' } }))
    await expect(api('/documents')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN', message: 'No access.' } satisfies Partial<ApiError>)
  })
})
