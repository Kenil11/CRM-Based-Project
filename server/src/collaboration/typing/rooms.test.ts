import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { Socket } from 'node:net'
import { duplexPair } from 'node:stream'
import { setImmediate as flush } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import { env } from '../../config/env.js'
import { createSession, SESSION_COOKIE } from '../../core/auth.js'
import { User } from '../../models/user.js'
import { settingsSchema } from '../../services/typing/settings.js'
import { saveResult } from '../../services/typing/store.js'
import { attachTyping } from './server.js'

vi.mock('../../services/typing/store.js', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/typing/store.js')>(),
  saveResult: vi.fn(async () => ({}))
}))

type Player = {
  userId: string
  rank: number
  progress: number
  ready: boolean
  connected: boolean
  finished: boolean
  wpm: number
  metrics?: { correct: number, accuracy: number }
}
type State = {
  type: 'state'
  room: {
    phase: string
    players: Player[]
    code: string
    hostId: string
    text?: string
    startsAt: number
    endsAt: number
    roundId: string
  }
  nextSeq: number
  serverNow: number
  restoreKeys?: string[]
}
type Packet = State | { type: 'error', code: string } | { type: 'left' }

const http = createServer()
const clients: WebSocket[] = []
let gateway: ReturnType<typeof attachTyping>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  vi.spyOn(User.collection, 'findOne').mockImplementation(async filter => ({
    _id: filter._id, role: 'viewer', displayName: String(filter._id), tokenVersion: 1, isActive: true
  }))
  gateway = attachTyping(http)
})

afterEach(async () => {
  for (const client of clients.splice(0)) client.close()
  await flush()
  await gateway.close()
  http.removeAllListeners('upgrade')
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

// Run the actual HTTP upgrade, JWT, ws frames and server listeners over in-memory
// stream pairs. No listening port or running database is needed.
async function connect(id = randomBytes(12).toString('hex'), origin = env.corsOrigins[0]) {
  const token = id ? await createSession({
    id, role: 'viewer', displayName: id, email: id + '@test.invalid',
    avatarUrl: null, isActive: true, tokenVersion: 1
  }) : ''
  const socket = new WebSocket('ws://typing.test/api/v1/typing', {
    origin,
    headers: { cookie: SESSION_COOKIE + '=' + token },
    createConnection() {
      const [sender, receiver] = duplexPair()
      http.emit('connection', receiver)
      return sender as Socket
    }
  })
  clients.push(socket)
  const packets: Packet[] = []
  socket.on('message', data => packets.push(JSON.parse(data.toString())))
  const closed = once(socket, 'close').then(([code]) => code)
  await once(socket, 'open')
  await flush()
  return {
    id, socket, packets, closed,
    get state() {
      const state = packets.filter((packet): packet is State => packet.type === 'state').at(-1)
      if (!state) throw new Error('Missing room update. Received ' + JSON.stringify(packets))
      return state
    },
    async send(command: object) {
      const start = packets.length
      // The first frame may be buffered until async JWT verification resolves.
      const firstReply = !start ? once(socket, 'message') : undefined
      socket.send(JSON.stringify(command))
      await firstReply
      await flush()
      return packets.slice(start)
    }
  }
}

async function pass(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await flush()
}

const ready = { type: 'ready', ready: true }
const start = { type: 'start' }
const input = (roundId: string, seq: number, text: string) => ({
  type: 'input', roundId, seq, keys: Array.from(text)
})
const error = (code: string) => expect.arrayContaining([expect.objectContaining({ type: 'error', code })])
const target = settingsSchema.parse({ customText: 'cat dog' })

async function lobby(settings = target) {
  const host = await connect()
  const guest = await connect()
  await host.send({ type: 'create', settings })
  const { code } = host.state.room
  await guest.send({ type: 'join', code: code.toLowerCase() })
  return { host, guest, code }
}

async function countdown(settings = target) {
  const race = await lobby(settings)
  await race.host.send(ready)
  await race.guest.send(ready)
  await race.host.send(start)
  const { roundId } = race.host.state.room
  return { ...race, roundId }
}

describe('AC-10 AC-14 room permissions', () => {
  it('checks browser origin and session on upgrade', async () => {
    expect(await (await connect('')).closed).toBe(4401)
    expect(await (await connect(undefined, 'https://untrusted.invalid')).closed).toBe(4403)
  })

  it('requires a ready group, keeps settings host-only and bounds rooms at eight players', async () => {
    const { host, guest, code } = await lobby()
    expect(code).toMatch(/^[A-Z0-9]{6}$/)
    expect(guest.state.room.players).toHaveLength(2)
    expect(await guest.send(start)).toEqual(error('FORBIDDEN'))
    expect(await host.send(start)).toEqual(error('NOT_READY'))
    await guest.send(ready)
    await host.send(ready)
    const change = { type: 'settings', settings: settingsSchema.parse({ mode: 'words', words: 10 }) }
    expect(await guest.send(change)).toEqual(error('FORBIDDEN'))
    await host.send(change)
    expect(guest.state.room.players.every(player => !player.ready)).toBe(true)
    for (let i = 2; i < 8; i++) await (await connect()).send({ type: 'join', code })
    expect(host.state.room.players).toHaveLength(8)
    expect(await (await connect()).send({ type: 'join', code })).toEqual(error('ROOM_FULL'))
  })

  it('rejects malformed requests, spoofed scores and floods', async () => {
    const user = await connect()
    expect(await user.send({ type: 'create', settings: target, wpm: 999, userId: 'other' })).toEqual(error('INVALID_MESSAGE'))
    for (let i = 0; i < 65; i++) user.socket.send(JSON.stringify({ type: 'start' }))
    await flush()
    expect(user.packets).toEqual(error('RATE_LIMITED'))
  })
})

describe('AC-11 AC-12 authoritative timing, progress and ranking', () => {
  it('broadcasts one target, rejects early and duplicate progress, saves finishes and resets on rematch', async () => {
    const { host, guest, roundId, code } = await countdown()
    expect(guest.state.room).toMatchObject({ phase: 'countdown', roundId, text: 'cat dog' })
    expect(host.state.room.text).toBe(guest.state.room.text)
    expect(host.state.room.startsAt - host.state.serverNow).toBe(3000)
    expect(await guest.send(input(roundId, 0, 'cat'))).toEqual(error('BAD_PHASE'))
    expect(await (await connect()).send({ type: 'join', code })).toEqual(error('ROUND_ACTIVE'))
    await pass(3000)
    expect(host.state.room.phase).toBe('racing')
    await pass(1000)
    await host.send(input(roundId, 0, 'cat '))
    await pass(300)
    const leader = guest.state.room.players.find(player => player.userId === host.id)!
    expect(leader.progress).toBeCloseTo(4 / 7, 2)
    expect(leader.wpm).toBeGreaterThan(0)
    expect(await host.send(input(roundId, 0, 'cat '))).toEqual(error('BAD_SEQUENCE'))
    await host.send(input(roundId, 1, 'dog'))
    expect(host.state.room.endsAt - host.state.serverNow).toBe(15_000)
    await pass(1000)
    await guest.send(input(roundId, 0, 'cat dog'))
    await pass(250)
    expect(guest.state.room.phase).toBe('results')
    expect(guest.state.room.players).toEqual(expect.arrayContaining([
      expect.objectContaining({ userId: host.id, finished: true, rank: 1, metrics: expect.objectContaining({ correct: 7 }) }),
      expect.objectContaining({ userId: guest.id, finished: true, rank: 2 })
    ]))
    await guest.send(input(roundId, 1, 'dog'))
    expect(saveResult).toHaveBeenCalledTimes(2)
    await host.send({ type: 'rematch' })
    expect(guest.state.room.phase).toBe('lobby')
    expect(guest.state.room.players.every(player => !player.ready && player.progress === 0)).toBe(true)
  })

  it('ends grace with unfinished players and prevents impossible input bursts', async () => {
    const { host, guest, roundId } = await countdown()
    await pass(3000)
    expect(await guest.send(input(roundId, 0, 'x'.repeat(32)))).toEqual(error('TOO_FAST'))
    await pass(2000)
    await host.send(input(roundId, 0, 'cat dog'))
    await pass(14_500)
    expect(guest.state.room.phase).toBe('racing')
    await pass(1000)
    expect(guest.state.room.phase).toBe('results')
    expect(guest.state.room.players.find(player => player.userId === guest.id)?.finished).toBe(false)
  })

  it('never awards a win or starts grace for a skipped target under 90% correct', async () => {
    const { host, guest, roundId } = await countdown()
    await pass(4500)
    await guest.send(input(roundId, 0, 'c dog'))
    await pass(250)
    const skipped = host.state.room.players.find(player => player.userId === guest.id)
    expect(skipped).toMatchObject({ finished: false, metrics: { correct: 5 } })
    expect(host.state.room.endsAt - host.state.serverNow).toBeGreaterThan(15_000)
    await host.send(input(roundId, 0, 'cat dog'))
    await pass(250)
    expect(host.state.room.phase).toBe('results')
    expect(host.state.room.players.find(player => player.userId === host.id)?.rank).toBe(1)
    expect(saveResult).toHaveBeenCalledTimes(1)
  })

  it('uses a shared deadline and ranks timed players by computed speed', async () => {
    const { host, guest, roundId } = await countdown(settingsSchema.parse({ mode: 'time', seconds: 5 }))
    const text = guest.state.room.text!
    await pass(4000)
    await host.send(input(roundId, 0, text.slice(0, 2)))
    await guest.send(input(roundId, 0, text.slice(0, 5)))
    await pass(4250)
    expect(host.state.room.phase).toBe('results')
    expect(host.state.room.players.find(player => player.userId === guest.id)).toMatchObject({ rank: 1, wpm: 12 })
  })
})

describe('AC-13 race recovery and cleanup', () => {
  it('transfers host and restores only the reconnecting player’s accepted keys and sequence', async () => {
    const { host, guest, roundId, code } = await countdown()
    await pass(4000)
    await host.send(input(roundId, 0, 'cat '))
    host.socket.close()
    await host.closed
    await pass(500)
    expect(guest.state.room.hostId).toBe(guest.id)
    expect(guest.state.restoreKeys).toBeUndefined()
    const recovered = await connect(host.id)
    await recovered.send({ type: 'join', code })
    expect(recovered.state).toMatchObject({ restoreKeys: [...'cat '], nextSeq: 1 })
    await recovered.send(input(roundId, 1, 'dog'))
    expect(recovered.state.room.players.find(player => player.userId === host.id)?.finished).toBe(true)
  })

  it('removes expired disconnected and idle seats, then forgets the empty code', async () => {
    const { host, guest, code } = await lobby()
    guest.socket.close()
    await guest.closed
    await pass(31_000)
    expect(host.state.room.players).toHaveLength(1)
    await pass(121_000)
    expect(host.packets).toContainEqual({ type: 'left' })
    expect(await (await connect()).send({ type: 'join', code })).toEqual(error('ROOM_NOT_FOUND'))
  })
})
