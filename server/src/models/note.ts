import mongoose, { type Model, type Types } from 'mongoose'
import { imageSchema, shareSchema, timestampOptions, type ResourceShare, type StoredImage } from './shared.js'

export type NoteColor = 'yellow' | 'blue' | 'green' | 'pink' | 'purple' | 'orange' | 'gray'

export interface NoteRecord {
  ownerId: Types.ObjectId
  content: Record<string, unknown>
  plainText: string
  color: NoteColor
  isPinned: boolean
  rank: string
  revision: number
  shares: ResourceShare[]
  images: StoredImage[]
  deletedAt: Date | null
  deletedBy: Types.ObjectId | null
  createdAt: Date
  updatedAt: Date
}

const noteSchema = new mongoose.Schema<NoteRecord>({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  content: { type: mongoose.Schema.Types.Mixed, required: true },
  plainText: { type: String, default: '' },
  color: { type: String, enum: ['yellow', 'blue', 'green', 'pink', 'purple', 'orange', 'gray'], default: 'yellow' },
  isPinned: { type: Boolean, default: false },
  rank: { type: String, required: true },
  revision: { type: Number, default: 0 },
  shares: [shareSchema],
  images: [imageSchema],
  deletedAt: { type: Date, default: null },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, timestampOptions)

noteSchema.index({ ownerId: 1, deletedAt: 1, isPinned: -1, rank: 1 })
noteSchema.index({ 'shares.userId': 1, deletedAt: 1 })
noteSchema.index({ plainText: 'text' })

export const Note = (mongoose.models.Note as Model<NoteRecord> | undefined) ?? mongoose.model<NoteRecord>('Note', noteSchema)
