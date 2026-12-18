import { randomBytes, randomUUID } from 'node:crypto'
import type { AuthUser } from '../../core/types.js'
import { TypingScore, type Metrics } from '../../services/typing/metrics.js'
import { KeyBudget } from '../../services/typing/rate.js'
import { maxElapsedMs, maxEvents, type Settings } from '../../services/typing/settings.js'
import { generateText } from '../../services/typing/text.js'
import type { Command, Failure } from './wire.js'

interface Racer {
  user: AuthUser
  score: TypingScore
  keys: string[]
  nextSeq: number
  budget: KeyBudget
  finished: boolean
  metrics: Metrics | null
}

export class Round {
  readonly id = randomUUID()
  readonly seed = randomBytes(4).readUInt32BE(0)
  readonly startsAt: number
  readonly text: string
  readonly racers = new Map<string, Racer>()
  private readonly targetLength: number
  private readonly timed: boolean
  endsAt: number
  phase: 'countdown' | 'racing' | 'results' = 'countdown'

  constructor(settings: Settings, users: AuthUser[], now: number) {
    this.startsAt = now + 3000
    this.text = generateText(settings, this.seed)
    this.targetLength = Array.from(this.text).length
    this.timed = settings.mode === 'time'
    this.endsAt = this.startsAt + (this.timed ? settings.seconds * 1000 : maxElapsedMs)
    for (const user of users) {
      this.racers.set(user.id, {
        user, score: new TypingScore(this.text, settings), keys: [], nextSeq: 0,
        budget: new KeyBudget(this.startsAt), finished: false, metrics: null,
      })
    }
  }

  input(id: string, command: Extract<Command, { type: 'input' }>, now: number): Failure | undefined {
    const racer = this.racers.get(id)
    if (!racer || this.phase !== 'racing' || now < this.startsAt || now >= this.endsAt || racer.metrics) {
      return 'BAD_PHASE'
    }
    if (command.roundId !== this.id || racer.nextSeq !== command.seq) return 'BAD_SEQUENCE'
    const elapsed = Math.max(1, now - this.startsAt)
    const total = racer.keys.length + command.keys.length
    if (total > maxEvents || !racer.budget.allow(command.keys.length, now)) return 'TOO_FAST'

    for (const key of command.keys) {
      racer.keys.push(key)
      racer.score.apply(key, elapsed)
      if (racer.score.finished) break
    }
    racer.nextSeq++
    if (!racer.score.finished) return
    racer.metrics = racer.score.metrics(elapsed)
    if (racer.metrics.wpm > 360) return 'TOO_FAST'
    racer.finished = racer.metrics.correct * 10 >= this.targetLength * 9
    if (racer.finished) this.endsAt = Math.min(this.endsAt, now + 15_000)
  }

  advance(now: number, members: ReadonlyMap<string, unknown>) {
    if (this.phase === 'results' || now < this.startsAt) return
    this.phase = 'racing'
    const allDone = [...this.racers.values()].every(racer => racer.metrics || !members.has(racer.user.id))
    if (now < this.endsAt && !allDone) return
    this.phase = 'results'
    this.endsAt = Math.min(this.endsAt, now)
    for (const racer of this.racers.values()) {
      if (racer.metrics) continue
      racer.metrics = racer.score.metrics(Math.max(1, this.endsAt - this.startsAt))
      racer.finished = this.timed && members.has(racer.user.id) && racer.score.attempts > 0 && racer.metrics.wpm <= 360
    }
  }

  standings(now: number) {
    const rows = [...this.racers.values()]
    const leading = Math.max(1, ...rows.map(racer => racer.score.correct))
    return rows.map(({ user, score, finished, metrics }) => ({
      userId: user.id, displayName: user.displayName,
      progress: this.timed ? score.correct / leading : score.progress,
      wpm: metrics?.wpm ?? score.wpm(now - this.startsAt),
      finished, metrics, accuracy: score.accuracy, correct: score.correct,
    })).sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1
      const order = this.timed ? b.wpm - a.wpm
        : a.finished ? a.metrics!.elapsedMs - b.metrics!.elapsedMs
          : b.correct - a.correct
      return order || b.accuracy - a.accuracy || a.userId.localeCompare(b.userId)
    }).map(({ accuracy, correct, ...row }) => row)
  }
}
