import mongoose, { type Model, type Types } from 'mongoose'
import { shareSchema, timestampOptions, type ResourceShare } from './shared.js'

export type DocumentPageSize = 'a4' | 'letter'
export type DocumentKind = 'document' | 'whiteboard'

export interface DocumentRecord {
  title: string
  ownerId: Types.ObjectId
  kind: DocumentKind
  pageSize: DocumentPageSize
  starredBy: Types.ObjectId[]
  shares: ResourceShare[]
  deletedAt: Date | null
  deletedBy: Types.ObjectId | null
  contentText: string
  contentRevision: number
  lastSnapshotAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const documentSchema = new mongoose.Schema<DocumentRecord>({
  title: { type: String, required: true, trim: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  kind: { type: String, enum: ['document', 'whiteboard'], default: 'document', index: true },
  pageSize: { type: String, enum: ['a4', 'letter'], default: 'a4' },
  starredBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  shares: [shareSchema],
  deletedAt: { type: Date, default: null, index: true },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  contentText: { type: String, default: '' },
  contentRevision: { type: Number, default: 0 },
  lastSnapshotAt: { type: Date, default: null },
}, timestampOptions)

documentSchema.index({ ownerId: 1, deletedAt: 1, updatedAt: -1 })
documentSchema.index({ 'shares.userId': 1, deletedAt: 1 })
documentSchema.index({ title: 'text', contentText: 'text' })

export const Document = (mongoose.models.Document as Model<DocumentRecord> | undefined) ?? mongoose.model<DocumentRecord>('Document', documentSchema)
