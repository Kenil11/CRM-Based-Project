import mongoose, { type Model, type Types } from 'mongoose'
import { timestampOptions } from './shared.js'

export interface YDocumentStateRecord {
  documentId: Types.ObjectId
  state: Buffer
  stateVector: Buffer
  contentHash: string
  byteLength: number
  persistedAt: Date
  createdAt: Date
  updatedAt: Date
}

const yDocumentStateSchema = new mongoose.Schema<YDocumentStateRecord>({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true, unique: true },
  state: { type: Buffer, required: true },
  stateVector: { type: Buffer, required: true },
  contentHash: { type: String, required: true },
  byteLength: { type: Number, required: true },
  persistedAt: { type: Date, default: Date.now },
}, timestampOptions)

export const YDocumentState = (mongoose.models.YDocumentState as Model<YDocumentStateRecord> | undefined) ?? mongoose.model<YDocumentStateRecord>('YDocumentState', yDocumentStateSchema)
