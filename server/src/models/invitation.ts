import mongoose, { type Model } from 'mongoose'

interface InvitationRecord {
  _id: string
  codeHash: string
  role: 'editor' | 'viewer'
  expiresAt: Date
}

// The normalized email is the primary key. Reissuing replaces the previous code.
const invitationSchema = new mongoose.Schema<InvitationRecord>({
  _id: { type: String, required: true },
  codeHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['editor', 'viewer'], required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { strict: 'throw' })

export const Invitation = (mongoose.models.Invitation as Model<InvitationRecord> | undefined)
  ?? mongoose.model<InvitationRecord>('Invitation', invitationSchema)
