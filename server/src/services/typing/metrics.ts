import type { KeyEvent, Settings } from './settings.js'

export interface Metrics {
  wpm: number
  rawWpm: number
  accuracy: number
  consistency: number
  correct: number
  incorrect: number
  extra: number
  missed: number
  elapsedMs: number
  graph: number[]
}

function consistency(graph: number[]) {
  const mean = graph.reduce((sum, value) => sum + value, 0) / graph.length
  if (!mean) return 0
  const variance = graph.reduce((sum, value) => sum + (value - mean) ** 2, 0) / graph.length
  return Math.max(0, 100 * (1 - Math.sqrt(variance) / mean))
}

/** Constant-time per keystroke. Only the current word can be edited. */
export class TypingScore {
  private words: string[][]
  private length: number
  private index = 0
  private offset = 0
  private entered: string[] = []
  private hits = 0
  private samples: number[] = []
  private incorrect = 0
  private extra = 0
  private missed = 0
  attempts = 0
  correct = 0
  finished = false

  constructor(text: string, private readonly settings: Settings) {
    this.words = text.split(' ').map(word => Array.from(word))
    this.length = Array.from(text).length
  }

  get progress() {
    const word = this.words[this.index]!
    return this.length ? (this.offset + Math.min(word.length, this.entered.length)) / this.length : 0
  }

  get accuracy() {
    return this.attempts ? 100 * this.hits / this.attempts : 0
  }

  wpm(elapsedMs: number) {
    return elapsedMs > 0 ? 12_000 * this.correct / elapsedMs : 0
  }

  private hit(at: number) {
    this.correct++
    this.hits++
    const bucket = Math.floor(at / 1000)
    this.samples[bucket] = (this.samples[bucket] ?? 0) + 12
  }

  apply(key: string, at: number) {
    if (this.finished) return
    const word = this.words[this.index]!
    const zen = this.settings.mode === 'zen'
    if (key === 'Backspace') {
      if (this.settings.noBackspace || !this.entered.length) return
      const removed = this.entered.pop()
      if (zen || removed === word[this.entered.length]) this.correct--
      else if (this.entered.length >= word.length) this.extra--
      else this.incorrect--
      return
    }
    const position = this.entered.length
    const last = this.index === this.words.length - 1
    if (!zen && key === ' ') {
      if (!position || (last && !this.settings.stopOnError)) return
      this.attempts++
      if (last || (this.settings.stopOnError && position < word.length)) return
      this.missed += Math.max(0, word.length - position)
      this.hit(at)
      this.index++
      this.offset += word.length + 1
      this.entered = []
      return
    }
    this.attempts++
    if (zen || key === word[position]) this.hit(at)
    else if (this.settings.stopOnError) return
    else if (position >= word.length) this.extra++
    else this.incorrect++
    this.entered.push(key)
    if (last && !zen && this.settings.mode !== 'time' && this.entered.length === word.length) {
      this.finished = true
    }
  }

  metrics(elapsedMs: number): Metrics {
    const length = Math.max(1, Math.ceil(elapsedMs / 1000))
    const graph = Array.from({ length }, (_, index) => this.samples[index] ?? 0)
    // Include a final event that landed exactly on the closing boundary.
    graph[length - 1]! += this.samples[length] ?? 0
    return {
      wpm: this.wpm(elapsedMs),
      rawWpm: elapsedMs > 0 ? 12_000 * this.attempts / elapsedMs : 0,
      accuracy: this.accuracy,
      consistency: consistency(graph),
      correct: this.correct,
      incorrect: this.incorrect,
      extra: this.extra,
      missed: this.missed,
      elapsedMs, graph,
    }
  }
}

export function score(text: string, settings: Settings, events: KeyEvent[], elapsedMs: number) {
  const run = new TypingScore(text, settings)
  for (const [at, key] of events) run.apply(key, at)
  return run.metrics(elapsedMs)
}
