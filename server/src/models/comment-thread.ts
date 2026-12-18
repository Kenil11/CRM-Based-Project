import mongoose, { type Model, type Types } from 'mongoose'
import { timestampOptions } from './shared.js'

export interface CommentAnchor {
  startRelativePosition: string
  endRelativePosition: string
  quote: string
}

export interface CommentThreadRecord {
  documentId: Types.ObjectId
  anchor: CommentAnchor
  createdBy: Types.ObjectId
  resolvedAt: Date | null
  resolvedBy: Types.ObjectId | null
  createdAt: Date
  updatedAt: Date
}

const commentThreadSchema = new mongoose.Schema<CommentThreadRecord>({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
  anchor: {
    startRelativePosition: { type: String, required: true },
    endRelativePosition: { type: String, required: true },
    quote: { type: String, required: true },
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  resolvedAt: { type: Date, default: null },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, timestampOptions)

commentThreadSchema.index({ documentId: 1, resolvedAt: 1, createdAt: 1 })

export const CommentThread = (mongoose.models.CommentThread as Model<CommentThreadRecord> | undefined) ?? mongoose.model<CommentThreadRecord>('CommentThread', commentThreadSchema)
