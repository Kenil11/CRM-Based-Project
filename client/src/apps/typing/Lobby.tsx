import { useState } from 'react'
import { Check, Copy, Crown, Users } from 'lucide-react'
import { Avatar, Badge, Button, Card, Input } from '../../components/ui'
import { settingsLabel } from './settings'
import { SettingsDialog } from './SettingsDialog'
import type { RaceConnection } from './use-race'
import type { Settings } from './types'

export function RoomEntry({ race, settings, invite }: { race: RaceConnection; settings: Settings; invite: string }) {
  const [code, setCode] = useState(invite)
  const [invalid, setInvalid] = useState(false)
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
      <Card className="flex flex-col items-start gap-4 p-6">
        <Users className="typing-accent" />
        <h2 className="text-xl font-semibold">Host a race</h2>
        <p className="text-sm leading-relaxed text-muted">Invite up to seven teammates. You can change the test in the lobby.</p>
        <p className="text-sm font-medium">{settingsLabel(settings)}</p>
        {settings.customText && <p className="text-xs text-muted">Your pasted target will be visible to room members.</p>}
        <Button className="mt-auto" disabled={race.connecting} onClick={() => race.enter({ type: 'create', settings })}>Create room</Button>
      </Card>
      <Card className="p-6">
        <h2 className="mb-3 text-xl font-semibold">Join a race</h2>
        <form className="grid gap-4" onSubmit={e => {
          e.preventDefault()
          const value = code.trim().toUpperCase()
          if (!/^[A-Z0-9]{6}$/.test(value)) return setInvalid(true)
          race.enter({ type: 'join', code: value })
        }}>
          <label className="grid gap-2 text-sm font-medium">Room code
            <Input value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setInvalid(false) }}
              placeholder="6 characters" autoComplete="off" autoCapitalize="characters" spellCheck={false}
              className="font-mono tracking-wider" aria-invalid={invalid} />
          </label>
          {invalid && <p role="alert" className="text-sm text-danger">Enter a six-character room code.</p>}
          <Button type="submit" variant="secondary" className="justify-self-start" disabled={race.connecting}>Join room</Button>
        </form>
      </Card>
      {race.connecting && <p role="status" className="col-span-full text-sm text-muted">Connecting…</p>}
    </div>
  )
}

export function Lobby({ race, selfId }: { race: RaceConnection; selfId: string }) {
  const { room } = race.state!
  const [customizing, customize] = useState(false)
  const [copy, setCopy] = useState<'done' | 'manual'>()
  const link = new URL(window.location.pathname, window.location.origin)
  link.searchParams.set('room', room.code)
  const host = room.hostId === selfId
  const me = room.players.find(p => p.userId === selfId)
  const ready = room.players.length >= 2 && room.players.every(p => p.connected && p.ready)
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link.href)
      setCopy('done')
    } catch { setCopy('manual') }
  }
  return (
    <Card className="space-y-5 p-5 sm:p-7">
      <div className="flex flex-wrap items-center gap-4">
        <div>
          <h2 className="mb-1 text-sm text-muted">Room code</h2>
          <strong className="select-all font-mono text-3xl tracking-widest">{room.code}</strong>
        </div>
        <Button size="sm" variant="secondary" onClick={copyLink}><Copy size={16} />Copy link</Button>
        {copy === 'done' && <span role="status" className="text-sm text-muted">Link copied</span>}
      </div>
      {copy === 'manual' && <label className="block text-sm">Copy this invite link
        <Input value={link.href} readOnly onFocus={e => e.target.select()} /></label>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas p-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{settingsLabel(room.settings)}</p>
          <p className="mt-1 text-xs text-muted">Changing settings resets readiness. {room.settings.mode !== 'time' && 'Match at least 90% of the target to qualify.'}</p>
        </div>
        {host && <Button size="sm" variant="secondary" onClick={() => customize(true)}>Customize</Button>}
      </div>
      <h3 className="text-sm font-semibold">Players · {room.players.length}/8</h3>
      <ul className="divide-y divide-line">
        {room.players.map(p => (
          <li key={p.userId} className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <Avatar name={p.displayName} />
            <strong className="min-w-0 truncate font-medium">{p.displayName}</strong>
            {p.userId === selfId && <span className="text-xs text-muted">You</span>}
            {p.userId === room.hostId && <Badge tone="brand"><Crown className="mr-1 size-3" />Host</Badge>}
            <span className="ml-auto flex items-center gap-1 text-xs text-muted">
              {p.ready && <Check size={14} />}{!p.connected ? 'Disconnected' : p.ready ? 'Ready' : 'Not ready'}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <p className="mr-auto text-xs text-muted">{ready ? 'Waiting for the host to start.' : 'At least two players must join and everyone must be ready.'}</p>
        <Button variant={me?.ready ? 'secondary' : 'primary'} aria-pressed={me?.ready}
          onClick={() => race.send({ type: 'ready', ready: !me?.ready })}>{me?.ready ? 'Unready' : 'Ready'}</Button>
        {host && <Button disabled={!ready} onClick={() => race.send({ type: 'start' })}>Start race</Button>}
      </div>
      {host && customizing && <SettingsDialog room settings={room.settings} onClose={() => customize(false)}
        apply={settings => { race.send({ type: 'settings', settings }); customize(false) }} />}
    </Card>
  )
}
