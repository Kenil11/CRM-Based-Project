import mongoose, { type Model, type Types } from 'mongoose'
import { timestampOptions } from './shared.js'

export interface DocumentActivityRecord {
  documentId: Types.ObjectId
  userId: Types.ObjectId
  lastOpenedAt: Date
  createdAt: Date
  updatedAt: Date
}

const documentActivitySchema = new mongoose.Schema<DocumentActivityRecord>({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  lastOpenedAt: { type: Date, default: Date.now },
}, timestampOptions)

documentActivitySchema.index({ documentId: 1, userId: 1 }, { unique: true })
documentActivitySchema.index({ userId: 1, lastOpenedAt: -1 })

export const DocumentActivity = (mongoose.models.DocumentActivity as Model<DocumentActivityRecord> | undefined) ?? mongoose.model<DocumentActivityRecord>('DocumentActivity', documentActivitySchema)
