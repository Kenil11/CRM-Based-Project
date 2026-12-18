import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      JWT_SECRET: 'test-only-secret-that-is-at-least-32-characters',
    },
    include: ['src/**/*.test.ts'],
    coverage: { reporter: ['text', 'json', 'html'] },
  },
})
