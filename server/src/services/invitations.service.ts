import { createHash, randomBytes } from 'node:crypto'
import { createSession } from '../core/auth.js'
import { AppError } from '../core/errors.js'
import { Invitation } from '../models/invitation.js'
import { User } from '../models/user.js'
import { createUser } from './users.service.js'

function digest(code: string) {
  return createHash('sha256').update(code).digest('hex')
}

export async function issueInvitation({ email, role }: { email: string; role: 'editor' | 'viewer' }) {
  if (await User.exists({ email })) throw new AppError('CONFLICT', 'A user with this email already exists.')
  const inviteCode = randomBytes(16).toString('base64url')
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000)
  await Invitation.updateOne({ _id: email }, { $set: { role, codeHash: digest(inviteCode), expiresAt } }, { upsert: true })
  return { inviteCode, expiresAt }
}

export async function registerMember(input: { displayName: string; email: string; password: string; inviteCode: string }) {
  const { email, displayName, password, inviteCode } = input
  // Claim exactly once, even if two requests arrive before Mongo's TTL cleanup.
  const grant = await Invitation.findOneAndDelete({ _id: email, codeHash: digest(inviteCode), expiresAt: { $gt: new Date() } })
  if (!grant) throw new AppError('FORBIDDEN', 'Check your work email and invite code, or ask your administrator for a new code.')
  const user = await createUser({ displayName, email, password, role: grant.role, avatarUrl: null })
  const sessionToken = await createSession({ ...user, tokenVersion: 0 })
  return { user, sessionToken }
}
