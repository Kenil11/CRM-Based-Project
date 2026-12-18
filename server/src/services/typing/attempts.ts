import { randomBytes, randomUUID } from 'node:crypto'
import { AppError } from '../../core/errors.js'
import type { AuthUser } from '../../core/types.js'
import type { KeyEvent, Settings } from './settings.js'
import { generateText } from './text.js'
import { TypingScore } from './metrics.js'
import { KeyBudget } from './rate.js'
import { saveResult } from './store.js'

interface Challenge {
  issued: number
  settings: Settings
  seed: number
}

const pending = new Map<string, Map<string, Challenge>>()
const ttl = 3_600_000
let sweepAt = 0

export function createAttempt(userId: string, settings: Settings) {
  const issued = Date.now()
  if (issued >= sweepAt) {
    for (const [owner, attempts] of pending) {
      for (const [id, attempt] of attempts) {
        if (issued - attempt.issued > ttl) attempts.delete(id)
      }
      if (!attempts.size) pending.delete(owner)
    }
    sweepAt = issued + 60_000
  }
  const attempts = pending.get(userId) ?? new Map<string, Challenge>()
  pending.set(userId, attempts)
  if (attempts.size >= 12) attempts.delete(attempts.keys().next().value!)
  const attemptId = randomUUID()
  const seed = randomBytes(4).readUInt32BE(0)
  attempts.set(attemptId, { issued, settings, seed })
  return { attemptId, settings, seed, text: generateText(settings, seed) }
}

function invalid(): never {
  throw new AppError('VALIDATION_ERROR', 'The submitted keystrokes or timing do not match this attempt.')
}

export async function finishAttempt(user: AuthUser, body: {
  attemptId: string
  elapsedMs: number
  events: KeyEvent[]
}) {
  const { attemptId, elapsedMs, events } = body
  const attempts = pending.get(user.id)
  const challenge = attempts?.get(attemptId)
  const now = Date.now()
  if (!challenge || now - challenge.issued > ttl) {
    throw new AppError('CONFLICT', 'This attempt has expired or was already saved.')
  }
  const { settings, seed } = challenge
  const timed = settings.mode === 'time'
  if (elapsedMs > now - challenge.issued + 250 || (timed && elapsedMs !== settings.seconds * 1000)) invalid()
  if (events[0]?.[0] !== 0 || events[0][1] === 'Backspace') invalid()

  const run = new TypingScore(generateText(settings, seed), settings)
  const budget = new KeyBudget(0)
  let previous = 0
  for (const [at, key] of events) {
    if (at > elapsedMs || at < previous || !budget.allow(1, at) || run.finished) invalid()
    run.apply(key, at)
    previous = at
  }
  if (!run.attempts) invalid()
  if (!timed && settings.mode !== 'zen' && (!run.finished || elapsedMs - previous > 250)) invalid()
  const metrics = run.metrics(elapsedMs)
  if (metrics.wpm > 360 && (!settings.customText && settings.mode !== 'zen' || elapsedMs >= 1000)) invalid()
  // Consume before the first await so two concurrent submissions cannot both win.
  attempts!.delete(attemptId)
  return saveResult(user, attemptId, settings, metrics, 'solo')
}
