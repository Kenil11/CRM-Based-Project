import mongoose, { type Model, type Types } from 'mongoose'
import type { Metrics } from '../../services/typing/metrics.js'
import type { Settings } from '../../services/typing/settings.js'
import { timestampOptions } from '../shared.js'

export interface TypingResultRecord extends Metrics {
  userId: Types.ObjectId
  displayName: string
  source: 'solo' | 'race'
  attemptId: string
  settings: Settings
  settingsKey: string
  custom: boolean
  mode: Settings['mode']
  createdAt: Date
}

const schema = new mongoose.Schema<TypingResultRecord>({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  displayName: { type: String, required: true },
  attemptId: { type: String, required: true },
  source: { type: String, enum: ['solo', 'race'], required: true },
  mode: { type: String, enum: ['time', 'words', 'quote', 'zen'], required: true },
  custom: { type: Boolean, required: true },
  settings: { type: mongoose.Schema.Types.Mixed, required: true },
  settingsKey: { type: String, required: true },
  wpm: { type: Number, required: true, min: 0 },
  rawWpm: { type: Number, required: true, min: 0 },
  accuracy: { type: Number, required: true, min: 0, max: 100 },
  consistency: { type: Number, required: true, min: 0, max: 100 },
  correct: { type: Number, required: true, min: 0 },
  incorrect: { type: Number, required: true, min: 0 },
  extra: { type: Number, required: true, min: 0 },
  missed: { type: Number, required: true, min: 0 },
  elapsedMs: { type: Number, required: true, min: 1 },
  graph: { type: [Number], required: true },
}, timestampOptions)

schema.index({ userId: 1, attemptId: 1 }, { unique: true })
schema.index({ userId: 1, createdAt: -1 })
schema.index({ userId: 1, settingsKey: 1, wpm: -1, accuracy: -1, _id: 1 })
schema.index({ custom: 1, mode: 1, createdAt: -1 })

export const TypingResult = (mongoose.models.TypingResult as Model<TypingResultRecord> | undefined)
  ?? mongoose.model<TypingResultRecord>('TypingResult', schema)
