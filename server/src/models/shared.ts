import mongoose, { type Types } from 'mongoose'

export type SharePermission = 'editor' | 'viewer'

export interface ResourceShare {
  userId: Types.ObjectId
  permission: SharePermission
  createdAt: Date
}

export interface StoredImage {
  secureUrl: string
  publicId: string
  width: number
  height: number
  alt: string
}

export const timestampOptions = { timestamps: true, strict: 'throw' as const }

export const shareSchema = new mongoose.Schema<ResourceShare>({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  permission: { type: String, enum: ['editor', 'viewer'], required: true },
  createdAt: { type: Date, default: Date.now },
}, { _id: false })

export const imageSchema = new mongoose.Schema<StoredImage>({
  secureUrl: { type: String, required: true },
  publicId: { type: String, required: true },
  width: { type: Number, required: true },
  height: { type: Number, required: true },
  alt: { type: String, default: '' },
}, { _id: false })
