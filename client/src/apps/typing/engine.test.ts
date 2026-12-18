import { describe, expect, it } from 'vitest'
import { TypingEngine } from './engine'
import { defaultSettings } from './types'

describe('AC-04 fast keyboard path', () => {
  it('retains every character in order in one synchronous burst and locks committed words', () => {
    const text = 'code '.repeat(499) + 'code'
    const engine = new TypingEngine(text, { ...defaultSettings, mode: 'words', words: 500 })
    for (const [i, key] of [...text].entries()) engine.push(key, i * 60)
    expect(engine.events.map(([, key]) => key).join('')).toBe(text)
    expect(engine.typed.map(word => word.join('')).join(' ')).toBe(text)
    expect(engine.finished).toBe(true)
    expect(engine.metrics(150000)).toMatchObject({ correct: 2499, incorrect: 0, accuracy: 100 })
  })

  it('classifies skipped, extra and incorrect letters while limiting backspace to the current word', () => {
    const engine = new TypingEngine('cat cat dog', { ...defaultSettings, mode: 'quote' })
    for (const key of [...'ct ', 'Backspace', ...'cats do']) engine.push(key, 0)
    expect(engine.state(0, 0)).toBe('correct')
    expect(engine.state(0, 1)).toBe('incorrect')
    expect(engine.state(0, 2)).toBe('missed')
    expect(engine.state(1, 3)).toBe('extra')
    expect(engine.state(2, 2)).toBe('pending')
    expect(engine.metrics(1000)).toMatchObject({ correct: 8, incorrect: 1, extra: 1, missed: 1 })
  })

  it('rejects mistakes and early separators in strict mode and prevents backspacing', () => {
    const engine = new TypingEngine('cat dog', { ...defaultSettings, mode: 'quote', noBackspace: true, stopOnError: true })
    for (const key of ['c', 'a', 'x', ' ', 'Backspace', 't', ' ', 'd', 'o', 'g']) engine.push(key, 0)
    expect(engine.finished).toBe(true)
    expect(engine.metrics(1000)).toMatchObject({ correct: 7, incorrect: 0, rawWpm: 108 })
    expect(engine.metrics(1000).accuracy).toBeCloseTo(700 / 9)
  })

  it('retains Zen locally, redacts what is sent and allows backspacing across spaces', () => {
    const engine = new TypingEngine('', { ...defaultSettings, mode: 'zen' })
    for (const key of [...'a b', 'Backspace', 'Backspace']) engine.push(key, 0)
    expect(engine.current).toEqual(['a'])
    expect(engine.events.map(([, key]) => key)).toEqual(['x', 'x', 'x', 'Backspace', 'Backspace'])
    expect(engine.metrics(1000)).toMatchObject({ wpm: 12, rawWpm: 36, accuracy: 100 })
  })
})

it('AC-07 counts the last key at the exact second boundary in the closing sample, as on the server', () => {
  const engine = new TypingEngine('go', { ...defaultSettings, mode: 'quote' })
  engine.push('g', 0)
  engine.push('o', 1000)
  expect(engine.metrics(1000).graph).toEqual([24])
})
