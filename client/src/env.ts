import { z } from 'zod'

const browserUrl = z.string().url().refine((value) => /^https?:\/\//.test(value), 'Must use http(s)')
const webSocketUrl = z.string().url().refine((value) => /^wss?:\/\//.test(value), 'Must use ws(s)')

const parsed = z.object({
  VITE_API_URL: browserUrl,
  VITE_WS_URL: webSocketUrl
}).safeParse(import.meta.env)

if (!parsed.success) {
  throw new Error(`Invalid client environment: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join(', ')}`)
}

export const env = parsed.data
