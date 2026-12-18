import { describe, expect, it } from 'vitest'
import { canCreate, canEdit, canOwn, type User } from './types'

const user = (role: User['role']): User => ({ id: role, email: `${role}@example.test`, displayName: role, role, avatarUrl: null, isActive: true })
describe('permission presentation helpers', () => {
  it('only exposes create actions to admins and editors', () => { expect(canCreate(user('admin'))).toBe(true); expect(canCreate(user('editor'))).toBe(true); expect(canCreate(user('viewer'))).toBe(false) })
  it('never exposes edit affordances to a company viewer', () => expect(canEdit('editor', user('viewer'))).toBe(false))
  it('recognizes owner and admin management rights', () => { expect(canOwn('owner')).toBe(true); expect(canOwn('admin')).toBe(true); expect(canOwn('editor')).toBe(false) })
})
