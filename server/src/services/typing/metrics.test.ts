import { describe, expect, it } from 'vitest'
import { score } from './metrics.js'
import { settingsSchema, type KeyEvent } from './settings.js'
import { generateText } from './text.js'

const settings = settingsSchema.parse({ mode: 'words', words: 2 })
const events = (keys: string[]): KeyEvent[] => keys.map((key, i) => [i * 100, key])

describe('AC-04 AC-07 scoring from input events', () => {
  it.each([
    ['ctt dog', 6, 1, 0, 0],
    ['ca dog', 6, 0, 0, 1],
    ['cats dog', 7, 0, 1, 0],
    [' cat  dog', 7, 0, 0, 0],
    ['ca', 2, 0, 0, 0]
  ] as const)('counts correct, wrong, extra and omitted letters for %j', (input, correct, incorrect, extra, missed) => {
    expect(score('cat dog', settings, events([...input]), 1000)).toMatchObject({ correct, incorrect, extra, missed })
  })

  it('retains correction costs and locks a committed word', () => {
    const keys = ['c', 'x', 'Backspace', 'a', 't', ' ', 'Backspace', 'd', 'o', 'g']
    const result = score('cat dog', settings, events(keys), 2000)
    expect(result).toMatchObject({
      correct: 7, incorrect: 0, wpm: 42, rawWpm: 48, accuracy: 87.5, graph: [84, 0], consistency: 0
    })
  })

  it('counts rejected attempts and ignores forbidden deletions', () => {
    const strict = { ...settings, noBackspace: true, stopOnError: true }
    const keys = ['c', ' ', 'x', 'Backspace', 'a', 't', ' ', 'd', 'o', 'g']
    const result = score('cat dog', strict, events(keys), 1000)
    expect(result).toMatchObject({ correct: 7, incorrect: 0, rawWpm: 108, consistency: 100 })
    expect(result.accuracy).toBeCloseTo(700 / 9)
  })

  it('handles zero denominators, idle time and population deviation with partial buckets', () => {
    expect(score('code', settings, [], 0)).toMatchObject({ wpm: 0, rawWpm: 0, accuracy: 0, consistency: 0 })
    const result = score('code', settings, [[0, 'c'], [1000, 'o'], [1100, 'd'], [1250, 'e']], 1250)
    expect(result).toMatchObject({ graph: [12, 36], consistency: 50, accuracy: 100 })
    expect(score('go', settings, [[0, 'g'], [1000, 'o']], 1000).graph).toEqual([24])
  })
})

describe('AC-05 reproducible target generation', () => {
  it('respects list, difficulty and word count while keeping generation deterministic', () => {
    const variants = new Set<string>()
    for (const list of ['everyday', 'technical']) {
      for (const difficulty of ['common', 'medium', 'hard']) {
        const options = settingsSchema.parse({ mode: 'words', words: 50, list, difficulty })
        const text = generateText(options, 9876)
        expect(generateText(options, 9876)).toBe(text)
        expect(generateText(options, 8765)).not.toBe(text)
        expect(text.split(' ')).toHaveLength(50)
        expect(text).toMatch(/^[a-z ]+$/)
        variants.add(text)
      }
    }
    expect(variants.size).toBe(6)
  })

  it('toggles capitals, digits and punctuation independently', () => {
    const options = { ...settings, words: 100 }
    expect(generateText({ ...options, capitals: true }, 1)).toMatch(/[A-Z]/)
    expect(generateText({ ...options, numbers: true }, 2)).toMatch(/[0-9]/)
    expect(generateText({ ...options, punctuation: true }, 3)).toMatch(/[^a-zA-Z0-9 ]/)
    expect(generateText(settingsSchema.parse({ mode: 'zen' }), 4)).toBe('')
    expect(generateText(settingsSchema.parse({ customText: ' A\tB !  ' }), 5)).toBe('A B !')
  })
})
