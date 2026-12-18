import type { Metrics, Settings } from './types'

export type CharacterState = 'correct' | 'incorrect' | 'extra' | 'missed' | 'pending'

export class TypingEngine {
  readonly words: string[][]
  readonly typed: string[][] = [[]]
  readonly events: [number, string][] = []
  private readonly samples: number[] = []
  private hits = 0
  private attempts = 0
  private counts = { correct: 0, incorrect: 0, extra: 0, missed: 0 }
  index = 0
  finished = false
  rejected = false

  constructor(text: string, readonly settings: Settings) {
    this.words = text.split(' ').map(word => [...word])
  }

  get current() { return this.typed[this.index] }
  get zen() { return this.settings.mode === 'zen' }

  state(word: number, offset: number): CharacterState {
    const actual = this.typed[word]?.[offset]
    if (actual === undefined) return word < this.index ? 'missed' : 'pending'
    if (this.zen || this.words[word][offset] === actual) return 'correct'
    return offset >= this.words[word].length ? 'extra' : 'incorrect'
  }

  // Mutate only this attempt. The renderer repaints the affected letters, independently of React.
  push(key: string, elapsedMs: number) {
    if (this.finished || this.events.length >= 30000) return false
    const pos = this.current.length
    const target = this.words[this.index]
    const last = this.index === this.words.length - 1
    const separator = !this.zen && key === ' '
    this.rejected = false
    if (key === 'Backspace') {
      if (!pos || this.settings.noBackspace) return false
      const state = this.state(this.index, pos - 1)
      if (state !== 'pending') this.counts[state]--
      this.current.pop()
      this.events.push([elapsedMs, key])
      return true
    }
    if (key !== ' ' && !/^[^\p{Cc}\p{Cs}\s]$/u.test(key)) return false
    if (separator && (!pos || (last && !this.settings.stopOnError))) return false

    // Private Zen content never crosses the network.
    this.events.push([elapsedMs, this.zen ? 'x' : key])
    this.attempts++
    if (!this.zen && this.settings.stopOnError && (separator ? last || pos !== target.length : key !== target[pos])) {
      this.rejected = true
      return true
    }
    if (separator) {
      this.counts.missed += Math.max(0, target.length - pos)
      this.index++
      this.typed.push([])
    } else {
      this.current.push(key)
      if (last && !this.zen && this.settings.mode !== 'time' && this.current.length === target.length) {
        this.finished = true
      }
    }
    if (this.zen || separator || target[pos] === key) {
      this.counts.correct++
      this.hits++
      const second = Math.floor(elapsedMs / 1000)
      this.samples[second] = (this.samples[second] ?? 0) + 12
    } else if (pos >= target.length) this.counts.extra++
    else this.counts.incorrect++
    return true
  }

  wpm(elapsedMs: number) {
    return elapsedMs > 0 ? 12000 * this.counts.correct / elapsedMs : 0
  }

  metrics(elapsedMs: number): Metrics {
    const length = Math.max(1, Math.ceil(elapsedMs / 1000))
    const graph = Array.from({ length }, (_, i) => this.samples[i] ?? 0)
    graph[length - 1] += this.samples[length] ?? 0
    const mean = length ? this.hits * 12 / length : 0
    const variance = length ? graph.reduce((sum, n) => sum + (n - mean) ** 2, 0) / length : 0
    return {
      ...this.counts,
      wpm: this.wpm(elapsedMs),
      rawWpm: elapsedMs > 0 ? this.attempts * 12000 / elapsedMs : 0,
      accuracy: this.attempts ? 100 * this.hits / this.attempts : 0,
      consistency: mean ? Math.max(0, 100 * (1 - Math.sqrt(variance) / mean)) : 0,
      elapsedMs, graph,
    }
  }
}
