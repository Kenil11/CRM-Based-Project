import mongoose, { type Model, type Types } from 'mongoose'
import { timestampOptions } from './shared.js'

export type VersionKind = 'automatic' | 'named' | 'pre_restore'

export interface DocumentVersionRecord {
  documentId: Types.ObjectId
  sequence: number
  kind: VersionKind
  name: string | null
  createdBy: Types.ObjectId | null
  yState: Buffer
  previewHtml: string
  contentHash: string
  wordCount: number
  restoredFromVersionId: Types.ObjectId | null
  createdAt: Date
  updatedAt: Date
}

const documentVersionSchema = new mongoose.Schema<DocumentVersionRecord>({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
  sequence: { type: Number, required: true },
  kind: { type: String, enum: ['automatic', 'named', 'pre_restore'], required: true },
  name: { type: String, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  yState: { type: Buffer, required: true },
  previewHtml: { type: String, default: '' },
  contentHash: { type: String, required: true },
  wordCount: { type: Number, default: 0 },
  restoredFromVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'DocumentVersion', default: null },
}, timestampOptions)

documentVersionSchema.index({ documentId: 1, sequence: 1 }, { unique: true })
documentVersionSchema.index({ documentId: 1, createdAt: -1 })

export const DocumentVersion = (mongoose.models.DocumentVersion as Model<DocumentVersionRecord> | undefined) ?? mongoose.model<DocumentVersionRecord>('DocumentVersion', documentVersionSchema)
