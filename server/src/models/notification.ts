import mongoose, { type Model, type Types } from 'mongoose'
import { timestampOptions } from './shared.js'

export type NotificationType = 'mention' | 'share'
export type NotificationResourceType = 'document' | 'note' | 'spreadsheet' | 'whiteboard' | 'event'

export interface NotificationRecord {
  userId: Types.ObjectId
  type: NotificationType
  actorId: Types.ObjectId
  resourceType: NotificationResourceType
  resourceId: Types.ObjectId
  commentThreadId: Types.ObjectId | null
  readAt: Date | null
  payload: Record<string, unknown>
  createdAt: Date
  updatedAt: Date
}

const notificationSchema = new mongoose.Schema<NotificationRecord>({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['mention', 'share'], required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  resourceType: { type: String, enum: ['document', 'note', 'spreadsheet', 'whiteboard', 'event'], required: true },
  resourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
  commentThreadId: { type: mongoose.Schema.Types.ObjectId, default: null },
  readAt: { type: Date, default: null },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
}, timestampOptions)

notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 })

export const Notification = (mongoose.models.Notification as Model<NotificationRecord> | undefined) ?? mongoose.model<NotificationRecord>('Notification', notificationSchema)
