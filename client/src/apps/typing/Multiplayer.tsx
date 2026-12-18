import { useEffect, useState } from 'react'
import { Button, Card } from '../../components/ui'
import { useAuth } from '../../core/auth'
import { Lobby, RoomEntry } from './Lobby'
import { Results } from './Results'
import { RaceTrack } from './scenes'
import { TypingSurface } from './TypingSurface'
import { useRace, type RaceConnection } from './use-race'
import type { Settings } from './types'

function Countdown({ deadline, offset }: { deadline: number; offset?: number }) {
  const seconds = () => Math.ceil((deadline - (offset === undefined ? Date.now() : performance.now() + offset)) / 1000)
  const [value, setValue] = useState(seconds)
  useEffect(() => {
    const timer = window.setInterval(() => setValue(seconds()), 100)
    return () => window.clearInterval(timer)
  }, [deadline, offset])
  return <>{Math.max(0, value)}</>
}

function Finish({ race, selfId }: { race: RaceConnection; selfId: string }) {
  const { room } = race.state!
  const me = room.players.find(p => p.userId === selfId)
  const winner = room.players.find(p => p.finished)
  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="break-words text-xl font-semibold" role="status">{winner ? winner.displayName + ' won the race' : 'No qualifying finishers'}</h2>
          {room.hostId === selfId && <Button onClick={() => race.send({ type: 'rematch' })}>Rematch</Button>}
        </div>
        <ol className="divide-y divide-line">
          {room.players.map(p => (
            <li key={p.userId} className="flex flex-wrap items-center gap-3 py-3 text-sm tabular-nums">
              <span className="typing-accent font-semibold">{p.finished ? '#' + p.rank : 'DNF'}</span>
              <span className="mr-auto font-medium">{p.displayName}{p.userId === selfId && ' (You)'}</span>
              <strong>{Math.round(p.wpm)} WPM</strong>
              {p.metrics && <details className="basis-full text-xs text-muted">
                <summary className="cursor-pointer">{p.metrics.accuracy.toFixed(1)}% accuracy · {(p.metrics.elapsedMs / 1000).toFixed(1)}s · Details</summary>
                <p className="mt-2">Raw WPM {Math.round(p.metrics.rawWpm)} · Consistency {p.metrics.consistency.toFixed(1)}% ·
                  Correct {p.metrics.correct} · Incorrect {p.metrics.incorrect} · Extra {p.metrics.extra} · Missed {p.metrics.missed}</p>
              </details>}
            </li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-muted">DNF means the player did not finish or qualify.</p>
      </Card>
      {me?.metrics && <Results metrics={me.metrics} />}
    </div>
  )
}

function Round({ race, selfId }: { race: RaceConnection; selfId: string }) {
  const { room, revision, restore, serverTime } = race.state!
  const me = room.players.find(p => p.userId === selfId)
  const winner = room.players.find(p => p.finished)
  const lanes = room.players.map(p => ({
    id: p.userId, name: p.displayName, rank: p.rank, progress: p.progress, wpm: p.wpm, connected: p.connected,
  })).sort((a, b) => a.id.localeCompare(b.id))
  return (
    <div className="space-y-4">
      <RaceTrack lanes={lanes} selfId={selfId} />
      {winner && room.endsAt && <p role="status" className="text-sm font-medium">{winner.displayName} finished first. <Countdown deadline={room.endsAt} offset={serverTime} />s remaining.</p>}
      {race.disconnected ? null : room.phase === 'countdown' ? (
        <Card className="grid min-h-48 place-items-center text-center" role="status">
          <div>Get ready<strong className="typing-accent mt-2 block text-6xl"><Countdown deadline={room.startsAt!} offset={serverTime} /></strong></div>
        </Card>
      ) : me?.metrics ? (
        <p role="status">{me.finished ? 'Finished!' : 'Did not qualify.'} Waiting for the other racers.</p>
      ) : (
        <TypingSurface key={revision} text={room.text ?? ''} settings={room.settings}
          race={{ keys: restore, start: room.startsAt! - serverTime, send: race.input, wpm: me?.wpm ?? 0 }} />
      )}
    </div>
  )
}

export function Multiplayer({ settings, invite, showCode }: { settings: Settings; invite: string; showCode: (code: string) => void }) {
  const selfId = useAuth().user!.id
  const race = useRace(invite, showCode)
  const room = race.state?.room
  const host = room?.players.find(p => p.userId === room.hostId)
  return (
    <div className="space-y-4">
      {race.error && <p role="alert" className="rounded-lg bg-panel p-3 text-sm text-danger">{race.error}</p>}
      {!room ? <RoomEntry race={race} settings={settings} invite={invite} /> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted" role="status">Hosted by {host?.displayName}{host?.userId === selfId && ' (You)'}</p>
            <Button variant="secondary" size="sm" onClick={race.leave}>Leave room</Button>
          </div>
          {race.disconnected && <p role="status">Reconnecting… <Countdown deadline={race.disconnected} />s left</p>}
          {room.phase === 'lobby' ? <fieldset disabled={!!race.disconnected}><Lobby race={race} selfId={selfId} /></fieldset>
            : room.phase === 'results' ? <fieldset disabled={!!race.disconnected}><Finish race={race} selfId={selfId} /></fieldset>
            : <Round race={race} selfId={selfId} />}
        </>
      )}
    </div>
  )
}
