import { randomInt } from 'node:crypto'
import type { AuthUser } from '../../core/types.js'
import { RateLimit } from '../../services/typing/rate.js'
import type { Settings } from '../../services/typing/settings.js'
import { saveResult } from '../../services/typing/store.js'
import { Round } from './round.js'
import { commandSchema, failure, type Command } from './wire.js'

interface Peer {
  user: AuthUser
  room?: Room
  send: (message: object) => void
  close: (code: number) => void
}

interface Seat {
  user: AuthUser
  peer?: Peer
  ready: boolean
  activeAt: number
  disconnectedAt?: number
}

interface Room {
  code: string
  hostId: string
  members: Map<string, Seat>
  settings: Settings
  round?: Round
  lastUpdate: number
}

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = () => Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')

function broadcast(room: Room, now: number, includeText = false, resumeId?: string) {
  const round = room.round
  const rows = round?.standings(now) ?? [...room.members.values()].map(({ user }) => ({
    userId: user.id, displayName: user.displayName, wpm: 0, progress: 0, metrics: null, finished: false,
  }))
  const players = rows.map((row, index) => {
    const seat = room.members.get(row.userId)
    return { ...row, connected: !!seat?.peer, rank: index + 1, ready: !!seat?.ready }
  })
  const snapshot = {
    players, settings: room.settings, hostId: room.hostId, code: room.code,
    phase: round?.phase ?? 'lobby', roundId: round?.id ?? '',
    startsAt: round?.startsAt ?? null, endsAt: round?.endsAt ?? null, seed: round?.seed ?? 0,
  }
  for (const [id, { peer }] of room.members) {
    if (!peer) continue
    const racer = round?.racers.get(id)
    const restore = resumeId === id
    peer.send({
      type: 'state', serverNow: now, nextSeq: racer?.nextSeq ?? 0,
      room: round && (includeText || restore) ? { ...snapshot, text: round.text } : snapshot,
      ...(restore && { restoreKeys: racer?.keys ?? [] }),
    })
  }
  room.lastUpdate = now
}

function transferHost(room: Room) {
  if (room.members.get(room.hostId)?.peer) return
  room.hostId = [...room.members.values()].find(seat => seat.peer)?.user.id ?? ''
}

/** Transport-free room lifecycle. One active seat per account on this server. */
export class RaceHub {
  private readonly rooms = new Map<string, Room>()
  private readonly membership = new Map<string, Room>()
  private readonly frames = new RateLimit(60, 1000)
  private readonly entries = new RateLimit(30, 60_000)
  private readonly saves = new Set<Promise<void>>()

  constructor(private readonly save = saveResult) {}

  connect(user: AuthUser, send: Peer['send'], close: Peer['close'] = () => {}) {
    const peer: Peer = { user, send, close }
    return {
      receive: (message: unknown) => {
        const now = Date.now()
        if (!this.frames.allow(user.id, now)) return send(failure('RATE_LIMITED'))
        const parsed = commandSchema.safeParse(message)
        if (!parsed.success) return send(failure('INVALID_MESSAGE'))
        this.action(peer, parsed.data, now)
      },
      disconnect: () => {
        const room = peer.room
        const seat = room?.members.get(user.id)
        if (!room || seat?.peer !== peer) return
        peer.room = undefined
        seat.peer = undefined
        seat.disconnectedAt = Date.now()
        seat.ready = false
        transferHost(room)
        broadcast(room, seat.disconnectedAt)
      },
    }
  }

  private enter(peer: Peer, command: Extract<Command, { type: 'create' | 'join' }>, now: number) {
    const { user, send } = peer
    if (peer.room) return send(failure('ALREADY_JOINED'))
    if (!this.entries.allow(user.id, now)) return send(failure('RATE_LIMITED'))
    let room: Room
    if (command.type === 'create') {
      if (command.settings.mode === 'zen') return send(failure('INVALID_SETTINGS'))
      let newCode = code()
      while (this.rooms.has(newCode)) newCode = code()
      room = { code: newCode, members: new Map(), hostId: user.id, settings: command.settings, lastUpdate: now }
    } else {
      const existing = this.rooms.get(command.code)
      if (!existing) return send(failure('ROOM_NOT_FOUND'))
      this.update(existing, now)
      if (!existing.members.size) return send(failure('ROOM_NOT_FOUND'))
      room = existing
    }
    const previous = this.membership.get(user.id)
    const current = room.members.get(user.id)
    if (!current && room.round) return send(failure('ROUND_ACTIVE'))
    if (!current && room.members.size >= 8) return send(failure('ROOM_FULL'))
    if (previous && previous !== room) {
      if (previous.members.get(user.id)?.peer) return send(failure('ALREADY_JOINED'))
      this.remove(previous, user.id)
      this.update(previous, now, true)
    }
    if (current?.peer) {
      current.peer.room = undefined
      current.peer.close(4409)
    }
    room.members.set(user.id, { user, peer, ready: current?.ready ?? false, activeAt: now })
    peer.room = room
    transferHost(room)
    this.membership.set(user.id, room)
    this.rooms.set(room.code, room)
    broadcast(room, now, false, current ? user.id : undefined)
  }

  private action(peer: Peer, command: Command, now: number) {
    if (command.type === 'create' || command.type === 'join') return this.enter(peer, command, now)
    const { room, user, send } = peer
    if (!room) return send(failure('ROOM_NOT_FOUND'))
    this.update(room, now)
    const seat = room.members.get(user.id)
    if (seat?.peer !== peer) return
    seat.activeAt = now
    if (command.type === 'leave') {
      this.remove(room, user.id)
      send({ type: 'left' })
      this.update(room, now, true)
      return
    }
    if (command.type === 'input') {
      if (!room.round) return send(failure('BAD_PHASE'))
      const error = room.round.input(user.id, command, now)
      if (error) send(failure(error))
      const completed = room.round.racers.get(user.id)?.metrics
      if (!error && completed) this.persist(room, room.round, user.id)
      this.update(room, now, !!completed && !error)
      return
    }
    if (command.type !== 'ready' && room.hostId !== user.id) return send(failure('FORBIDDEN'))
    if (command.type === 'rematch') {
      if (room.round?.phase !== 'results') return send(failure('BAD_PHASE'))
      room.round = undefined
      for (const member of room.members.values()) member.ready = false
    } else {
      if (room.round) return send(failure('BAD_PHASE'))
      if (command.type === 'ready') seat.ready = command.ready
      if (command.type === 'settings') {
        if (command.settings.mode === 'zen') return send(failure('INVALID_SETTINGS'))
        room.settings = command.settings
        for (const member of room.members.values()) member.ready = false
      }
      if (command.type === 'start') {
        const members = [...room.members.values()]
        if (members.length < 2 || members.some(member => !member.peer || !member.ready)) {
          return send(failure('NOT_READY'))
        }
        room.round = new Round(room.settings, members.map(member => member.user), now)
      }
    }
    broadcast(room, now, command.type === 'start')
  }

  private remove(room: Room, id: string) {
    const peer = room.members.get(id)?.peer
    if (peer) peer.room = undefined
    room.members.delete(id)
    this.membership.delete(id)
    if (!room.members.size) this.rooms.delete(room.code)
    transferHost(room)
  }

  private persist(room: Room, round: Round, id: string) {
    const racer = round.racers.get(id)
    if (!racer?.finished || !racer.metrics) return
    // A winner can leave during grace. Save as soon as a finite score is final.
    const pending = this.save(racer.user, round.id, room.settings, racer.metrics, 'race')
      .then(() => {})
      .catch(() => { room.members.get(id)?.peer?.send(failure('SAVE_FAILED')) })
      .finally(() => this.saves.delete(pending))
    this.saves.add(pending)
  }

  async drain() {
    await Promise.all(this.saves)
  }

  private update(room: Room, now: number, changed = false) {
    const round = room.round
    const previous = round?.phase
    for (const [id, seat] of room.members) {
      if (!seat.peer) {
        if (now - seat.disconnectedAt! < 30_000) continue
      } else {
        if ((round && previous !== 'results') || now - seat.activeAt < 120_000) continue
        seat.peer.send(failure('IDLE'))
        seat.peer.send({ type: 'left' })
      }
      this.remove(room, id)
      changed = true
    }
    if (!room.members.size) return
    round?.advance(now, room.members)
    const transitioned = previous !== round?.phase
    if (round && transitioned && round.phase === 'results') {
      for (const seat of room.members.values()) seat.activeAt = now
      if (room.settings.mode === 'time') {
        for (const id of round.racers.keys()) this.persist(room, round, id)
      }
    }
    const refresh = previous === 'racing' ? 200 : previous === 'countdown' ? 1000 : Infinity
    if (changed || transitioned || now - room.lastUpdate >= refresh) {
      broadcast(room, now, transitioned && round?.phase === 'racing')
    }
  }

  tick() {
    const now = Date.now()
    for (const room of this.rooms.values()) this.update(room, now)
  }
}
