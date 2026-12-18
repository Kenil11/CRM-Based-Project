import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../app.js'
import { createSession, SESSION_COOKIE } from '../core/auth.js'
import { User } from '../models/user.js'

const app = createApp()
const base = '/api/v1/typing'

async function account() {
  const id = randomBytes(12).toString('hex')
  const actor = {
    id, email: id + '@test.invalid', displayName: 'Test viewer',
    avatarUrl: null, role: 'viewer' as const, tokenVersion: 1, isActive: true
  }
  const session = await createSession(actor)
  const csrf = await app.request('/api/v1/auth/csrf')
  const { csrfToken } = await csrf.json()
  const cookie = SESSION_COOKIE + '=' + session + '; ' + csrf.headers.get('set-cookie')!.split(';')[0]
  const headers = { cookie, 'x-csrf-token': csrfToken, 'content-type': 'application/json' }
  return {
    id,
    cookie,
    get: (path: string) => app.request(base + path, { headers }),
    post: (path: string, payload: unknown) => app.request(base + path, {
      method: 'POST', headers, body: JSON.stringify(payload)
    }),
    remove: (path: string) => app.request(base + path, { method: 'DELETE', headers })
  }
}

beforeEach(() => {
  vi.spyOn(User.collection, 'findOne').mockImplementation(async filter => ({
    _id: filter._id, displayName: 'Test viewer', role: 'viewer', isActive: true, tokenVersion: 1
  }))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('AC-14 Typing HTTP boundaries', () => {
  it('protects all read and write operations and requires CSRF for signed-in submissions', async () => {
    for (const path of ['/history', '/bests', '/leaderboard', '/presets']) {
      expect((await app.request(base + path)).status, path).toBe(401)
    }
    const { cookie } = await account()
    for (const path of ['/attempts', '/results', '/presets']) {
      const method = 'POST'
      expect((await app.request(base + path, { method })).status, path).toBe(401)
      const response = await app.request(base + path, { method, headers: { cookie } })
      expect(response.status, path).toBe(403)
      expect(await response.json()).toMatchObject({ error: { code: 'CSRF_INVALID' } })
    }
  })

  it('rejects invalid settings, forged results and malformed filters', async () => {
    const user = await account()
    for (const settings of [{ seconds: 4 }, { words: 501 }, { customText: '  ' }, { difficulty: 'unknown' }]) {
      const res = await user.post('/attempts', { settings })
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } })
    }
    expect((await user.post('/presets', { name: ' ', settings: {} })).status).toBe(400)
    expect((await user.get('/leaderboard?period=never')).status).toBe(400)
    expect((await user.get('/history?limit=101')).status).toBe(400)
    const attempt = await user.post('/attempts', { settings: { mode: 'zen' } })
    const { attemptId } = await attempt.json()
    const body = { attemptId, elapsedMs: 5000, events: [[0, 'x']] }
    for (const extra of [{ wpm: 120 }, { userId: user.id }, { events: [[0, 'paste']] },
      { events: [[0, 'a'], [3, 'b'], [1, 'c']] }, { events: Array(100).fill([0, 'x']), elapsedMs: 1 }]) {
      expect((await user.post('/results', { ...body, ...extra })).status).toBe(400)
    }
  })
})

describe('AC-02 AC-05 solo challenge issuance', () => {
  it('accepts all solo modes and normalizes only effective options', async () => {
    const user = await account()
    for (const mode of ['time', 'words', 'quote', 'zen']) {
      const issued = await user.post('/attempts', { settings: { mode } })
      expect(issued.status).toBe(201)
      const body = await issued.json()
      expect(body).toMatchObject({ attemptId: expect.any(String), seed: expect.any(Number), settings: { mode } })
      expect(body.text === '').toBe(mode === 'zen')
      if (mode === 'words') expect(body.text.split(' ')).toHaveLength(25)
    }
    const text = '  Cat\n  and\tDog #1!  '
    const challenge = await user.post('/attempts', { settings: { numbers: true, customText: text } })
    expect(await challenge.json()).toMatchObject({
      text: 'Cat and Dog #1!', settings: { mode: 'quote', numbers: false }
    })
  })
})

describe('AC-06 AC-08 AC-09 account-scoped persistence', () => {
  it('writes and reloads a private preset and always filters deletes by the signed-in owner', async () => {
    const user = await account()
    const other = await account()
    const { TypingPreset } = await import('../models/typing/preset.js')
    const { Types } = await import('mongoose')
    const id = new Types.ObjectId()
    const target = { customText: 'A private target' }
    const save = vi.spyOn(TypingPreset.collection, 'findOneAndUpdate').mockImplementation(async (filter, update) => ({
      _id: id, ...filter, ...(Array.isArray(update) ? {} : update.$set)
    }) as never)
    const response = await user.post('/presets', { name: '  Warmup  ', settings: target })
    expect(response.status).toBe(201)
    const { preset } = await response.json()
    expect(preset).toMatchObject({ id: String(id), name: 'Warmup', settings: target })
    expect(save.mock.calls[0]?.[0]).toMatchObject({ userId: new Types.ObjectId(user.id), name: 'Warmup' })
    expect(save).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ upsert: true }))

    const list = vi.spyOn(TypingPreset.collection, 'find').mockImplementation(filter => ({
      toArray: async () => String(filter.userId) === user.id ? [{ ...preset, _id: id }] : []
    }) as never)
    expect(await (await user.get('/presets')).json()).toEqual({ items: [preset] })
    expect(await (await other.get('/presets')).json()).toEqual({ items: [] })
    expect(list.mock.calls[1]?.[0]).toMatchObject({ userId: new Types.ObjectId(other.id) })

    vi.spyOn(TypingPreset.collection, 'deleteOne').mockImplementation(async filter => ({
      acknowledged: true, deletedCount: String(filter?.userId) === user.id && String(filter?._id) === String(id) ? 1 : 0
    }))
    expect((await other.remove('/presets/' + id)).status).toBe(404)
    expect((await user.remove('/presets/' + id)).status).toBe(204)
  })

  it('scores server-issued targets once, redacts source text and scopes history and bests', async () => {
    const { TypingResult } = await import('../models/typing/result.js')
    const { Types } = await import('mongoose')
    const user = await account()
    const owner = new Types.ObjectId(user.id)
    const insert = vi.spyOn(TypingResult.collection, 'insertOne').mockImplementation(async doc => ({
      acknowledged: true, insertedId: doc._id!
    }))
    const best = vi.spyOn(TypingResult.collection, 'findOne').mockImplementation(async () => ({
      _id: insert.mock.calls.at(-1)?.[0]._id
    }))
    vi.useFakeTimers({ toFake: ['Date'] })
    for (const customText of ['cat dog', 'dog cat', 'cat dog']) {
      const challenge = await user.post('/attempts', { settings: { customText } })
      const { attemptId } = await challenge.json()
      const events = Array.from(customText, (key, n) => [200 * n, key])
      const body = { attemptId, elapsedMs: 1200, events }
      vi.advanceTimersByTime(1200)
      const response = await user.post('/results', body)
      expect(response.status).toBe(201)
      expect(await response.json()).toMatchObject({ result: {
        userId: user.id, mode: 'quote', source: 'solo', custom: true, settings: { customText: '' },
        personalBest: true, wpm: 70, accuracy: 100, correct: 7, elapsedMs: 1200
      } })
      expect((await user.post('/results', body)).status).toBe(409)
    }
    expect(insert).toHaveBeenCalledTimes(3)
    const rows = insert.mock.calls.map(([doc]) => doc)
    expect(rows[0]).toMatchObject({ userId: owner, createdAt: expect.any(Date) })
    expect(JSON.stringify(rows)).not.toContain('cat dog')
    expect(rows[0]?.settingsKey).not.toBe(rows[1]?.settingsKey)
    expect(rows[0]?.settingsKey).toBe(rows[2]?.settingsKey)
    expect(best.mock.calls[0]?.[0]).toMatchObject({ userId: owner, settingsKey: rows[0]?.settingsKey })

    const find = vi.spyOn(TypingResult.collection, 'find').mockImplementation(() => ({
      toArray: async () => [rows[2]]
    }) as never)
    const aggregated = vi.spyOn(TypingResult.collection, 'aggregate').mockReturnValueOnce({
      toArray: async () => [{ winner: rows[2]?._id }]
    } as never).mockReturnValueOnce({ toArray: async () => [rows[2], rows[1]] } as never)
    const history = await user.get('/history?limit=1')
    expect(await history.json()).toMatchObject({ items: [{ personalBest: true, userId: user.id }] })
    expect(find.mock.calls[0]?.[0]).toEqual({ userId: owner })
    expect(find.mock.calls[0]?.[1]).toMatchObject({ sort: { createdAt: -1 }, limit: 1 })
    const bests = await user.get('/bests')
    expect((await bests.json()).items).toHaveLength(2)
    expect(aggregated.mock.calls[1]?.[0]).toEqual(expect.arrayContaining([
      { $match: { userId: owner } }, expect.objectContaining({ $group: expect.objectContaining({ _id: '$settingsKey' }) })
    ]))
  })

  it('uses rolling time filters and ranks one public result per user', async () => {
    const { TypingResult } = await import('../models/typing/result.js')
    vi.useFakeTimers({ toFake: ['Date'] })
    const aggregate = vi.spyOn(TypingResult.collection, 'aggregate').mockImplementation(() => ({
      toArray: async () => []
    }) as never)
    for (const [period, days] of [['daily', 1], ['weekly', 7], ['all', 0]] as const) {
      const result = await (await account()).get('/leaderboard?period=' + period + (days ? '&mode=words' : ''))
      expect(await result.json()).toEqual({ items: [] })
      const pipeline = aggregate.mock.calls.at(-1)?.[0]
      expect(pipeline?.[0]).toEqual({ $match: {
        custom: false, mode: days ? 'words' : { $ne: 'zen' },
        ...(days ? { createdAt: { $gte: new Date(Date.now() - days * 86_400_000) } } : {})
      } })
      expect(pipeline?.[1]).toMatchObject({ $sort: { wpm: -1, accuracy: -1 } })
      expect(pipeline?.[2]).toMatchObject({ $group: { _id: '$userId' } })
    }
    expect(await (await (await account()).get('/leaderboard?mode=zen')).json()).toEqual({ items: [] })
    expect(aggregate).toHaveBeenCalledTimes(3)
  })
})
