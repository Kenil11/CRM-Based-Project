import { env } from '../config/env.js'

const weights = { debug: 10, info: 20, warn: 30, error: 40 } as const
type Level = keyof typeof weights

function write(level: Level, message: string, fields: Record<string, unknown> = {}) {
  if (weights[level] < weights[env.LOG_LEVEL]) return
  const redacted = Object.fromEntries(Object.entries(fields).filter(([key]) => !/password|token|cookie|authorization|secret/i.test(key)))
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level, message, ...redacted })}\n`)
}

export const logger = {
  debug: (message: string, fields?: Record<string, unknown>) => write('debug', message, fields),
  info: (message: string, fields?: Record<string, unknown>) => write('info', message, fields),
  warn: (message: string, fields?: Record<string, unknown>) => write('warn', message, fields),
  error: (message: string, fields?: Record<string, unknown>) => write('error', message, fields),
}
