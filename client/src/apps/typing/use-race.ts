import { useEffect, useRef, useState } from 'react'
import { env } from '../../env'
import { queryClient } from '../../core/query'
import type { Command, Entry, Message, Room } from './types'

interface RaceState {
  room: Room
  serverTime: number
  restore: string[]
  revision: number
}

const fatal: Record<number, string> = {
  4401: 'Sign in again to race.',
  4403: 'This origin cannot connect to races.',
  4409: 'You joined this room in another tab.',
}

export function useRace(invite: string, showCode: (code: string) => void) {
  const [entry, setEntry] = useState<Entry | null>(() => invite ? { type: 'join', code: invite } : null)
  const [state, setState] = useState<RaceState>()
  const [error, setError] = useState('')
  const [disconnected, setDisconnected] = useState<number>()
  const socket = useRef<WebSocket>()
  const next = useRef(0)
  const changeCode = useRef(showCode)
  changeCode.current = showCode

  function reset() {
    setEntry(null)
    setState(undefined)
    setDisconnected(undefined)
    changeCode.current('')
  }
  function send(command: Command) {
    if (socket.current?.readyState !== WebSocket.OPEN) return false
    socket.current.send(JSON.stringify(command))
    return true
  }
  function input(key: string) {
    if (!state || !send({ type: 'input', roundId: state.room.roundId, seq: next.current, keys: [key] })) return false
    next.current++
    return true
  }

  useEffect(() => {
    if (!entry) return
    let disposed = false
    let timer = 0
    let expiry = 0
    let code = ''
    let round = ''
    let revision = 0
    let grace = 0
    let lastPhase = ''
    let restore: string[] = []
    let text = ''

    function stop(message: string) {
      setError(message)
      disposed = true
      reset()
    }
    function connect() {
      if (disposed) return
      const ws = new WebSocket(new URL('typing', env.VITE_WS_URL))
      socket.current = ws
      ws.onopen = () => {
        if (!disposed) send(code ? { type: 'join', code } : entry!)
      }
      ws.onmessage = event => {
        if (disposed || socket.current !== ws) return
        const data = JSON.parse(event.data) as Message
        if (data.type === 'left') {
          disposed = true
          reset()
          return
        }
        if (data.type === 'error') {
          if (!code || grace || data.code === 'ROOM_NOT_FOUND') return stop(data.message)
          setError(data.message)
          // A failed input did not advance the server's sequence. Request
          // a fresh private replay instead of losing the following keys.
          if (lastPhase === 'racing' && ['BAD_SEQUENCE', 'TOO_FAST', 'RATE_LIMITED'].includes(data.code)) ws.close()
          return
        }
        const { room, restoreKeys } = data
        if (!code) changeCode.current(room.code)
        code = room.code
        if (round !== room.roundId || restoreKeys || grace || !revision) {
          text = room.text ?? ''
          restore = restoreKeys ?? []
          next.current = data.nextSeq
          revision++
          round = room.roundId
        } else if (room.text !== undefined) text = room.text
        if (lastPhase !== room.phase) {
          setError('')
          if (room.phase === 'results') void queryClient.invalidateQueries({ queryKey: ['typing-stats'] })
          lastPhase = room.phase
        }
        grace = 0
        clearTimeout(expiry)
        setDisconnected(undefined)
        setState({ room: { ...room, text }, restore, revision, serverTime: data.serverNow - performance.now() })
      }
      ws.onclose = event => {
        if (disposed) return
        if (fatal[event.code]) return stop(fatal[event.code])
        if (!code) return stop('Could not connect. Check your connection and try again.')
        if (!grace) {
          grace = Date.now() + 30_000
          setDisconnected(grace)
          expiry = window.setTimeout(() => stop('The 30-second reconnect window expired.'), 30_000)
        }
        timer = window.setTimeout(connect, 1000)
      }
    }
    // The first strict-mode effect is immediately disposed. Only connect the retained one.
    queueMicrotask(connect)
    return () => {
      disposed = true
      clearTimeout(timer)
      clearTimeout(expiry)
      socket.current?.close()
      socket.current = undefined
    }
  }, [entry])

  return {
    state, error, disconnected, send, input, connecting: !!entry && !state,
    enter: (action: Entry) => { setError(''); setEntry(action) },
    leave: () => { send({ type: 'leave' }); setError(''); reset() },
  }
}

export type RaceConnection = ReturnType<typeof useRace>
