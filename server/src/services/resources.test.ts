import { describe, expect, it } from 'vitest'
import { accessibleFilter, effectivePermission } from './resources.js'

const admin = { id: 'a', email: 'a@test', displayName: 'Admin', role: 'admin' as const, avatarUrl: null, isActive: true, tokenVersion: 0 }
const editor = { ...admin, id: 'e', role: 'editor' as const }
const viewer = { ...admin, id: 'v', role: 'viewer' as const }
const resource = { ownerId: 'e', shares: [{ userId: 'v', permission: 'editor' }] }

describe('resource authorization', () => {
  it('gives admins company-wide authority', () => expect(effectivePermission(resource, admin)).toBe('admin'))
  it('recognizes ownership', () => expect(effectivePermission(resource, editor)).toBe('owner'))
  it('never promotes a company viewer to editor', () => expect(effectivePermission(resource, viewer)).toBe('viewer'))
  it('builds a share-aware filter for non-admins', () => expect(accessibleFilter(editor)).toHaveProperty('$or'))
})
