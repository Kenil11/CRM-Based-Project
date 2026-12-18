import { z } from 'zod'
import { config as loadDotEnv } from 'dotenv'

loadDotEnv({ path: new URL('../../.env', import.meta.url), quiet: true })

const blankToUndefined = (value: unknown) => value === '' ? undefined : value

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  MONGODB_URI: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  JWT_SECRET: z.preprocess(blankToUndefined, z.string().min(32)),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  CLOUDINARY_CLOUD_NAME: z.preprocess(blankToUndefined, z.string().optional()),
  CLOUDINARY_API_KEY: z.preprocess(blankToUndefined, z.string().optional()),
  CLOUDINARY_API_SECRET: z.preprocess(blankToUndefined, z.string().optional()),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
})

export type Env = z.infer<typeof EnvSchema> & { corsOrigins: string[] }

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = EnvSchema.safeParse(source)
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.') || 'environment').join(', ')
    throw new Error(`Invalid server configuration: ${fields}`)
  }
  const corsOrigins = result.data.CORS_ORIGINS.split(',').map((value) => value.trim()).filter(Boolean)
  if (result.data.NODE_ENV === 'production') {
    const missing = [
      !result.data.MONGODB_URI && 'MONGODB_URI',
      !result.data.CLOUDINARY_CLOUD_NAME && 'CLOUDINARY_CLOUD_NAME',
      !result.data.CLOUDINARY_API_KEY && 'CLOUDINARY_API_KEY',
      !result.data.CLOUDINARY_API_SECRET && 'CLOUDINARY_API_SECRET',
    ].filter(Boolean)
    if (missing.length) throw new Error(`Missing required production configuration: ${missing.join(', ')}`)
    if (corsOrigins.includes('*')) throw new Error('CORS_ORIGINS cannot contain * in production')
  }
  return { ...result.data, corsOrigins }
}

export const env = parseEnv()
