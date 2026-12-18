import { createHash } from 'node:crypto'
import { Types } from 'mongoose'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../app.js'
import { createSession, SESSION_COOKIE } from '../core/auth.js'
import { Invitation } from '../models/invitation.js'
import { User } from '../models/user.js'

const app = createApp()
const email = 'alex@example.test'
const member = { email, displayName: 'Alex', password: 'TestingExample!8', inviteCode: 'test-code' }
const invite = { email: 'Alex@example.test', role: 'viewer' }

function post(path: string, input: object, headers: Record<string, string> = {}) {
  return app.request('/api/v1/' + path, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(input),
  })
}

async function session(role: 'admin' | 'editor') {
  const user = {
    id: '507f1f77bcf86cd799439011', role, tokenVersion: 0, displayName: 'Owner',
    isActive: true, email: 'owner@example.test', avatarUrl: null,
  }
  vi.spyOn(User.collection, 'findOne').mockResolvedValue({ ...user, _id: user.id })
  const csrf = await app.request('/api/v1/auth/csrf')
  const { csrfToken } = await csrf.json() as { csrfToken: string }
  return {
    'x-csrf-token': csrfToken,
    cookie: csrf.headers.get('set-cookie')!.split(';')[0] + '; ' + SESSION_COOKIE + '=' + await createSession(user),
  }
}

afterEach(() => { vi.restoreAllMocks() })

describe('invite-only registration', () => {
  it('keeps invitation creation behind the admin gate', async () => {
    expect((await post('users/invitations', invite)).status).toBe(401)
    expect((await post('users/invitations', invite, await session('editor'))).status).toBe(403)
    expect((await post('users/invitations', { ...invite, role: 'admin' }, await session('admin'))).status).toBe(400)
  })

  it('rejects weak passwords and role overrides before consuming a code', async () => {
    const claim = vi.spyOn(Invitation, 'findOneAndDelete')
    for (const invalid of [{ password: 'weak' }, { role: 'admin' }, { inviteCode: '' }]) {
      expect((await post('auth/register', { ...member, ...invalid })).status).toBe(400)
    }
    expect(claim).not.toHaveBeenCalled()
  })

  it('binds a single-use code to the normalized email and role, and issues only a safe profile and cookie', async () => {
    const headers = await session('admin')
    vi.spyOn(User, 'exists').mockResolvedValue(null)
    const write = vi.spyOn(Invitation.collection, 'updateOne').mockResolvedValue({
      acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0, upsertedId: null,
    })
    const response = await post('users/invitations', invite, headers)
    expect(response.status).toBe(201)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const { inviteCode } = await response.json() as { inviteCode: string }
    const digest = createHash('sha256').update(inviteCode).digest('hex')
    expect(write.mock.calls[0]?.[0]).toEqual({ _id: email })
    expect(write.mock.calls[0]?.[1]).toMatchObject({ $set: { codeHash: digest, role: 'viewer', expiresAt: expect.any(Date) } })
    const claim = vi.spyOn(Invitation, 'findOneAndDelete')
      .mockResolvedValueOnce(new Invitation({ _id: email, role: invite.role })).mockResolvedValue(null)
    const insert = vi.spyOn(User.collection, 'insertOne').mockResolvedValue({ acknowledged: true, insertedId: new Types.ObjectId() })
    const input = { ...member, email: invite.email, inviteCode }
    const created = await post('auth/register', input)
    expect(created.status).toBe(201)
    expect(claim.mock.calls[0]?.[0]).toEqual({ _id: email, codeHash: digest, expiresAt: { $gt: expect.any(Date) } })
    expect(insert.mock.calls[0]?.[0]).toMatchObject({ role: 'viewer', email, passwordHash: expect.stringMatching(/^\$2/) })
    expect(created.headers.get('set-cookie')).toMatch(/northstar_session=.*HttpOnly/i)
    expect(await created.json()).toEqual({ user: {
      id: expect.any(String), displayName: member.displayName, email, role: 'viewer', isActive: true, avatarUrl: null,
    } })
    const reused = await post('auth/register', input)
    expect(reused.status).toBe(403)
    expect(reused.headers.get('set-cookie')).toBeNull()
    expect(insert).toHaveBeenCalledOnce()
  })
})
