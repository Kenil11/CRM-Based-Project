import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { cn } from '../../lib/utils'
import { KeyboardScene, type KeyboardHandle } from './scenes'
import { defaultSettings } from './types'
import { Solo } from './Solo'
import { Scoreboards } from './Scoreboards'
import { Multiplayer } from './Multiplayer'
import './typing.css'

const views = ['Solo', 'Multiplayer', 'History', 'Leaderboard'] as const
type View = typeof views[number]

export default function TypingPage() {
  const [params, setParams] = useSearchParams()
  const invite = params.get('room') ?? ''
  const [view, setView] = useState<View>(invite ? 'Multiplayer' : 'Solo')
  const [settings, setSettings] = useState(defaultSettings)
  const keyboard = useRef<KeyboardHandle>(null)
  useEffect(() => { document.title = 'Typing Test · Northstar Workspace' }, [])

  function showCode(code: string) {
    setParams(code ? { room: code } : {}, { replace: true })
  }
  function open(next: View) {
    if (next !== 'Multiplayer' && invite) showCode('')
    setView(next)
  }
  return (
    <div data-typing-test className="mx-auto max-w-5xl p-4 md:p-6 lg:p-10">
      <header className="relative mb-7 border-b border-line">
        <div className="flex min-h-16 items-center justify-between gap-2">
          <h1 className="font-display text-3xl font-bold leading-none sm:text-4xl">Typing Test</h1>
          {view === 'Solo' && <KeyboardScene ref={keyboard} className="typing-hero pointer-events-none w-[270px]" />}
        </div>
        <nav aria-label="Typing Test views" className="typing-menu -mb-px flex flex-wrap gap-6 text-sm">
          {views.map(name => (
            <button key={name} type="button" aria-pressed={name === view} onClick={() => open(name)}
              className={cn('border-b-2 py-3 font-medium focus-visible:outline-brand',
                name === view ? 'border-brand font-semibold text-ink' : 'border-transparent text-muted hover:text-ink')}>
              {name}
            </button>
          ))}
        </nav>
      </header>
      {view === 'Solo' ? <Solo settings={settings} change={setSettings} keyboard={keyboard} history={() => open('History')} />
        : view === 'Multiplayer' ? <Multiplayer invite={invite} showCode={showCode} settings={settings.mode === 'zen' ? defaultSettings : settings} />
        : <Scoreboards global={view === 'Leaderboard'} practice={() => open('Solo')} />}
    </div>
  )
}
