import mongoose, { type Model } from 'mongoose'
import { timestampOptions } from './shared.js'

export type CompanyRole = 'admin' | 'editor' | 'viewer'

export interface UserRecord {
  email: string
  passwordHash: string
  displayName: string
  role: CompanyRole
  avatarUrl: string | null
  isActive: boolean
  tokenVersion: number
  lastLoginAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const userSchema = new mongoose.Schema<UserRecord>({
  email: { type: String, required: true, unique: true, index: true },
  passwordHash: { type: String, required: true, select: false },
  displayName: { type: String, required: true },
  role: { type: String, enum: ['admin', 'editor', 'viewer'], required: true },
  avatarUrl: { type: String, default: null },
  isActive: { type: Boolean, default: true, index: true },
  tokenVersion: { type: Number, default: 0 },
  lastLoginAt: { type: Date, default: null },
}, timestampOptions)

userSchema.pre('validate', function normalizeEmail() {
  if (typeof this.email === 'string') this.email = this.email.trim().toLowerCase()
  if (typeof this.displayName === 'string') this.displayName = this.displayName.trim()
})

userSchema.index({ isActive: 1, role: 1 })

export const User = (mongoose.models.User as Model<UserRecord> | undefined) ?? mongoose.model<UserRecord>('User', userSchema)
