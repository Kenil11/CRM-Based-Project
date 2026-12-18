import { hash } from 'bcryptjs'
import { env } from '../config/env.js'
import { collaborationEvents } from '../collaboration/events.js'
import { safeUser } from '../core/auth.js'
import { AppError, notFound } from '../core/errors.js'
import { decodeCursor, encodeCursor } from '../core/pagination.js'
import { escapeRegex } from '../core/schemas.js'
import type { AuthUser, Role } from '../core/types.js'
import { User } from '../models/user.js'
import { getDocumentFor, getNoteFor } from './resources.js'

export interface ListUsersInput {
  limit: number
  cursor?: string
  search?: string
  role?: Role
  status: 'active' | 'disabled' | 'all'
  sort: 'displayName' | 'email' | 'createdAt'
  order: 'asc' | 'desc'
}

export async function listUsers(q: ListUsersInput) {
  const signature = `users:${q.search ?? ''}:${q.role ?? ''}:${q.status}:${q.sort}:${q.order}`
  const decoded = decodeCursor(q.cursor, signature)
  const offset = decoded?.offset ?? 0

  const filter: Record<string, unknown> = {}
  if (q.search) {
    const pattern = escapeRegex(q.search)
    filter.$or = [{ displayName: { $regex: pattern, $options: 'i' } }, { email: { $regex: pattern, $options: 'i' } }]
  }
  if (q.role) filter.role = q.role
  if (q.status !== 'all') filter.isActive = q.status === 'active'

  const dir = q.order === 'asc' ? 1 : -1
  const rows = await User.find(filter)
    .sort({ [q.sort]: dir, _id: dir })
    .skip(offset)
    .limit(q.limit + 1)
    .lean()

  const hasNextPage = rows.length > q.limit
  const visible = rows.slice(0, q.limit)
  const nextCursor = hasNextPage && visible.length
    ? encodeCursor({ id: String(visible.at(-1)!._id), offset: offset + q.limit, signature })
    : null

  return {
    items: visible.map((u) => ({ ...safeUser(u), createdAt: u.createdAt, lastLoginAt: u.lastLoginAt ?? null })),
    pageInfo: { hasNextPage, nextCursor },
  }
}

export async function createUser(input: { email: string; displayName: string; role: Role; password: string; avatarUrl: string | null }) {
  if (await User.exists({ email: input.email })) {
    throw new AppError('CONFLICT', 'A user with this email already exists.')
  }
  const { password, ...profile } = input
  const user = await User.create({ ...profile, passwordHash: await hash(password, env.BCRYPT_ROUNDS) })
  return safeUser(user.toObject())
}

export async function getUserById(userId: string) {
  const user = await User.findById(userId).lean()
  if (!user) throw notFound('The user was not found.')
  return safeUser(user)
}

export async function updateUser(
  userId: string,
  input: { displayName?: string; role?: Role; avatarUrl?: string | null; isActive?: boolean },
) {
  const target = await User.findById(userId)
  if (!target) throw notFound('The user was not found.')

  const demotingOrDisablingAdmin = target.role === 'admin'
    && target.isActive
    && ((input.role && input.role !== 'admin') || input.isActive === false)

  if (demotingOrDisablingAdmin) {
    if (await User.countDocuments({ role: 'admin', isActive: true }) <= 1) {
      throw new AppError('LAST_ADMIN', 'The last active administrator cannot be disabled or demoted.')
    }
  }

  const prevRole = target.role
  const prevActive = target.isActive
  Object.assign(target, input)
  await target.save()

  if ((prevActive && !target.isActive) || prevRole !== target.role) {
    collaborationEvents.emit('userRevoked', userId)
  }

  return safeUser(target.toObject())
}

export async function resetUserPassword(userId: string, password: string) {
  const target = await User.findById(userId).select('+passwordHash')
  if (!target) throw notFound('The user was not found.')
  target.passwordHash = await hash(password, env.BCRYPT_ROUNDS)
  target.tokenVersion += 1
  await target.save()
  collaborationEvents.emit('userRevoked', userId)
}

export async function searchDirectoryUsers(
  actor: AuthUser,
  q: { search: string; limit: number; resourceType?: 'document' | 'note'; resourceId?: string },
) {
  const pattern = escapeRegex(q.search)
  const filter: Record<string, any> = {
    isActive: true,
    $or: [{ displayName: { $regex: pattern, $options: 'i' } }, { email: { $regex: pattern, $options: 'i' } }],
  }
  if (q.resourceType && q.resourceId) {
    const resource = q.resourceType === 'document'
      ? (await getDocumentFor(actor, q.resourceId)).document
      : (await getNoteFor(actor, q.resourceId)).note
    const accessibleIds = [resource.ownerId, ...resource.shares.map((share: any) => share.userId)]
    filter.$and = [{ $or: [{ _id: { $in: accessibleIds } }, { role: 'admin' }] }]
  }
  const rows = await User.find(filter).limit(q.limit).lean()
  return rows.map(safeUser)
}
