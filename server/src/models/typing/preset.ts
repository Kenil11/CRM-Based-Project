import mongoose, { type Model, type Types } from 'mongoose'
import { timestampOptions } from '../shared.js'
import type { Settings } from '../../services/typing/settings.js'

export interface TypingPresetRecord {
  userId: Types.ObjectId
  name: string
  settings: Settings
}

const schema = new mongoose.Schema<TypingPresetRecord>({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true, maxlength: 40 },
  settings: { type: mongoose.Schema.Types.Mixed, required: true },
}, timestampOptions)

schema.index({ userId: 1, name: 1 }, { unique: true })

export const TypingPreset = (mongoose.models.TypingPreset as Model<TypingPresetRecord> | undefined)
  ?? mongoose.model<TypingPresetRecord>('TypingPreset', schema)
