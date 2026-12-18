import { describe, expect, it } from 'vitest'
import { parseEnv } from './env.js'

describe('environment validation', () => {
  it('parses safe development defaults', () => {
    const value = parseEnv({ NODE_ENV: 'test', JWT_SECRET: 'test-only-secret-that-is-at-least-32-characters', CORS_ORIGINS: 'http://one.test,http://two.test' })
    expect(value.PORT).toBe(8787)
    expect(value.corsOrigins).toEqual(['http://one.test', 'http://two.test'])
  })
  it('rejects incomplete production configuration', () => {
    expect(() => parseEnv({ NODE_ENV: 'production', JWT_SECRET: 'test-only-secret-that-is-at-least-32-characters', CORS_ORIGINS: '*' })).toThrow(/Missing required production/)
  })
  it('rejects wildcard production CORS', () => {
    expect(() => parseEnv({ NODE_ENV: 'production', CORS_ORIGINS: '*', MONGODB_URI: 'mongodb://db', JWT_SECRET: 'x'.repeat(32), CLOUDINARY_CLOUD_NAME: 'c', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' })).toThrow(/cannot contain/)
  })
})
