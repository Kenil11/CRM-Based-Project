import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

describe('native Node model loading', () => {
  it('loads every split Mongoose model through the same tsx ESM boundary as the seed command', () => {
    const modelIndex = new URL('./index.ts', import.meta.url).href
    const output = execFileSync(process.execPath, [
      '--import',
      'tsx',
      '--input-type=module',
      '--eval',
      `await import(${JSON.stringify(modelIndex)}); process.stdout.write('models-loaded')`,
    ], {
      encoding: 'utf8',
      env: { ...process.env, NODE_ENV: 'test' },
    })

    expect(output).toBe('models-loaded')
  })
})
