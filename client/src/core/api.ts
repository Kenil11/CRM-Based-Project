import { env } from '../env'
import type { ApiErrorBody } from './types'

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
    public readonly requestId?: string
  ) { super(message); this.name = 'ApiError' }
}

let csrfToken: string | null = null
const stateChanging = new Set(['POST', 'PATCH', 'PUT', 'DELETE'])

async function getCsrfToken() {
  if (csrfToken) return csrfToken
  const response = await fetch(`${env.VITE_API_URL}/auth/csrf`, { credentials: 'include', cache: 'no-store' })
  if (!response.ok) throw await toApiError(response)
  const data = await response.json() as { csrfToken: string }
  csrfToken = data.csrfToken
  return csrfToken
}

async function toApiError(response: Response) {
  let body: ApiErrorBody | undefined
  try { body = await response.json() as ApiErrorBody } catch { /* binary/proxy error */ }
  return new ApiError(
    response.status,
    body?.error.code ?? 'REQUEST_FAILED',
    body?.error.message ?? `Request failed (${response.status})`,
    body?.error.details,
    body?.error.requestId
  )
}

export type RequestOptions = Omit<RequestInit, 'body'> & { body?: unknown; skipCsrf?: boolean }

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const headers = new Headers(options.headers)
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  if (stateChanging.has(method) && !options.skipCsrf) headers.set('X-CSRF-Token', await getCsrfToken())
  const response = await fetch(`${env.VITE_API_URL}${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  })
  if (!response.ok) {
    if (response.status === 403 && csrfToken && !options.skipCsrf) csrfToken = null
    throw await toApiError(response)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export async function apiBlob(path: string) {
  const response = await fetch(`${env.VITE_API_URL}${path}`, { credentials: 'include' })
  if (!response.ok) throw await toApiError(response)
  return { blob: await response.blob(), contentDisposition: response.headers.get('content-disposition') }
}

export async function uploadImage(file: File, target: { resourceType: 'document' | 'note'; resourceId: string }) {
  const { upload } = await api<{ upload: {
    cloudName: string; apiKey: string; timestamp: number; signature: string; folder: string;
    publicId: string; resourceType: string; maxBytes: number
  } }>('/uploads/sign', { method: 'POST', body: { ...target, fileName: file.name, mimeType: file.type, size: file.size } })

  const data = new FormData()
  data.set('file', file)
  data.set('api_key', upload.apiKey)
  data.set('timestamp', String(upload.timestamp))
  data.set('signature', upload.signature)
  data.set('folder', upload.folder)
  data.set('public_id', upload.publicId)
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(upload.cloudName)}/image/upload`, { method: 'POST', body: data })
  if (!response.ok) throw new ApiError(response.status, 'UPLOAD_FAILED', 'The image could not be uploaded.')
  return response.json() as Promise<{ secure_url: string; public_id: string; width: number; height: number; bytes: number; format: string }>
}

export function resetCsrfForTests() { csrfToken = null }
