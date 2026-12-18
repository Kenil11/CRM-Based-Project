import mongoose, { type Model, type Types } from 'mongoose'
import { timestampOptions } from './shared.js'

export interface CommentMessageRecord {
  threadId: Types.ObjectId
  authorId: Types.ObjectId
  body: string
  mentionUserIds: Types.ObjectId[]
  editedAt: Date | null
  deletedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const commentMessageSchema = new mongoose.Schema<CommentMessageRecord>({
  threadId: { type: mongoose.Schema.Types.ObjectId, ref: 'CommentThread', required: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true },
  mentionUserIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  editedAt: { type: Date, default: null },
  deletedAt: { type: Date, default: null },
}, timestampOptions)

commentMessageSchema.index({ threadId: 1, createdAt: 1 })

export const CommentMessage = (mongoose.models.CommentMessage as Model<CommentMessageRecord> | undefined) ?? mongoose.model<CommentMessageRecord>('CommentMessage', commentMessageSchema)
