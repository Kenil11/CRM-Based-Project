import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useRace } from './use-race'
import { defaultSettings, type Command, type Message, type Room } from './types'

class TestSocket {
  static OPEN = 1
  static instances: TestSocket[] = []
  readyState = 1
  sent: Command[] = []
  onopen?: () => void
  onmessage?: (event: { data: string }) => void
  onclose?: (event: { code: number }) => void

  constructor(readonly url: URL) {
    TestSocket.instances.push(this)
  }

  send(json: string) { this.sent.push(JSON.parse(json)) }
  receive(data: Message) { this.onmessage?.({ data: JSON.stringify(data) }) }
  close(code = 1000) {
    if (this.readyState !== 1) return
    this.readyState = 3
    this.onclose?.({ code })
  }
}

const room: Room = {
  code: 'POST42', hostId: 'test', settings: defaultSettings, players: [], seed: 4, phase: 'racing',
  startsAt: 3000, endsAt: 33_000, roundId: 'one', text: 'cat dog'
}

async function join() {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.stubGlobal('WebSocket', TestSocket)
  const codeChanged = vi.fn()
  const hook = renderHook(() => useRace(room.code, codeChanged))
  await act(async () => { await Promise.resolve() })
  const client = TestSocket.instances[0]
  act(() => client.onopen?.())
  expect(client.url.pathname).toMatch(/\/typing$/)
  expect(client.sent).toEqual([{ type: 'join', code: room.code }])
  act(() => client.receive({ type: 'state', room, nextSeq: 0, serverNow: 4000 }))
  return { ...hook, client, codeChanged }
}

afterEach(() => {
  TestSocket.instances = []
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('AC-11 retains the shared target between partial updates without rewinding unacknowledged input', async () => {
  const { client, result } = await join()
  act(() => { result.current.input('c') })
  act(() => client.receive({ type: 'state', room: { ...room, text: undefined }, nextSeq: 0, serverNow: 4200 }))
  expect(result.current.state?.room.text).toBe('cat dog')
  act(() => { result.current.input('a') })
  expect(client.sent.slice(1)).toEqual([
    { type: 'input', roundId: 'one', seq: 0, keys: ['c'] },
    { type: 'input', roundId: 'one', seq: 1, keys: ['a'] }
  ])
})

it('AC-13 reconnects with a private replay, resumes its sequence and stops on a replacement close', async () => {
  const { result, client } = await join()
  act(() => client.close(1006))
  expect(result.current.disconnected).toBe(Date.now() + 30_000)
  expect(result.current.input('z')).toBe(false)
  act(() => vi.advanceTimersByTime(1000))
  const replacement = TestSocket.instances[1]
  act(() => replacement.onopen?.())
  expect(replacement.sent).toEqual([{ type: 'join', code: room.code }])
  act(() => replacement.receive({ type: 'state', room, nextSeq: 2, serverNow: 5000, restoreKeys: ['c', 'a'] }))
  expect(result.current.disconnected).toBeUndefined()
  expect(result.current.state?.restore).toEqual(['c', 'a'])
  act(() => { result.current.input('t') })
  expect(replacement.sent[1]).toMatchObject({ seq: 2, keys: ['t'] })
  act(() => replacement.close(4409))
  act(() => vi.advanceTimersByTime(35_000))
  expect(TestSocket.instances).toHaveLength(2)
  expect(result.current.state).toBeUndefined()
  expect(result.current.error).toMatch(/another tab/)
})

it('AC-13 AC-16 ends failed reconnects after 30 seconds with a useful message', async () => {
  const { result, client, codeChanged } = await join()
  act(() => client.close(1006))
  act(() => vi.advanceTimersByTime(30_000))
  expect(result.current.error).toMatch(/expired/)
  expect(result.current.state).toBeUndefined()
  expect(codeChanged).toHaveBeenLastCalledWith('')
})
