import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Focus, RotateCcw } from 'lucide-react'
import { Button, Card } from '../../components/ui'
import { TypingEngine } from './engine'
import { createSurface } from './letter-surface'
import type { KeyboardHandle } from './scenes'
import type { Settings } from './types'

interface Props {
  text: string
  settings: Settings
  keyboard?: RefObject<KeyboardHandle>
  onRestart?: () => void
  onFinish?: (engine: TypingEngine, elapsedMs: number) => void
  race?: { start: number; keys: string[]; send: (key: string) => boolean; wpm: number }
}

// Remount once per attempt, new round or server-confirmed reconnect.
export function TypingSurface({ text, settings, keyboard, onRestart, onFinish, race }: Props) {
  const [engine] = useState(() => {
    const instance = new TypingEngine(text, settings)
    for (const key of race?.keys ?? []) instance.push(key, 0)
    return instance
  })
  const [focused, setFocused] = useState(false)
  const [active, setActive] = useState(!!race)
  const [submitted, setSubmitted] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const letters = useRef<HTMLDivElement>(null)
  const caret = useRef<HTMLDivElement>(null)
  const wpm = useRef<HTMLSpanElement>(null)
  const remaining = useRef<HTMLSpanElement>(null)
  const surface = useRef<ReturnType<typeof createSurface>>()
  const started = useRef<number | null>(race?.start ?? null)
  const ended = useRef(false)
  const description = useId()
  const timed = settings.mode === 'time'
  const limit = (timed ? settings.seconds : 1800) * 1000
  const elapsed = () => started.current === null ? 0 : Math.max(0, Math.round(performance.now() - started.current))

  function finish(ms: number) {
    if (ended.current || !engine.events.length) return
    ended.current = true
    if (race) setSubmitted(true)
    else onFinish?.(engine, Math.max(1, ms))
  }

  function updateReadout() {
    const ms = elapsed()
    if (!race && ms >= limit && !ended.current) finish(limit)
    if (remaining.current) {
      const value = timed ? Math.max(0, Math.ceil((limit - ms) / 1000))
        : engine.zen ? Math.floor(ms / 1000) : engine.words.length - engine.index
      remaining.current.textContent = String(value)
    }
    if (wpm.current && !race) wpm.current.textContent = String(Math.round(engine.wpm(Math.max(ms, 1000))))
  }

  useLayoutEffect(() => {
    surface.current = createSurface(engine, letters.current!, caret.current!)
    input.current?.focus({ preventScroll: true })
    updateReadout()
    const interval = window.setInterval(updateReadout, 100)
    return () => {
      surface.current?.destroy()
      window.clearInterval(interval)
    }
  }, [engine])

  function press(key: string, code = key) {
    if (ended.current) return
    const ms = elapsed()
    if (!race && ms >= limit) return finish(limit)
    const word = engine.index
    const offset = engine.current.length
    keyboard?.current?.press(code)
    if (race && !race.send(key)) return
    if (!engine.push(key, ms)) return
    if (started.current === null) {
      started.current = performance.now()
      setActive(true)
    }
    surface.current?.update(word, offset)
    if (word !== engine.index) updateReadout()
    if (engine.finished || (!race && engine.events.length >= 30000)) finish(ms)
  }

  const instruction = engine.zen ? 'Write freely. Finish when you’re ready.' :
    settings.noBackspace ? 'Space locks a word. Backspace is off.' : 'Space locks a word. Backspace edits the current word.'
  const mode = settings.customText ? 'Custom text' : settings.mode
  return (
    <Card className="typing-panel relative p-5 shadow-float sm:p-7 lg:p-9">
      <div className="flex items-center gap-5 tabular-nums">
        <div className="flex items-baseline gap-1.5">
          <span className="typing-accent text-3xl font-semibold tracking-tight" ref={remaining} />
          <span className="text-sm text-muted">{timed ? 'sec left' : engine.zen ? 'sec' : 'words left'}</span>
        </div>
        <div className="flex items-baseline gap-1.5 border-l border-line pl-5">
          <span className="text-2xl font-semibold tracking-tight" ref={wpm}>{race ? Math.round(race.wpm) : 0}</span>
          <span className="text-sm text-muted">WPM</span>
        </div>
        <span className="ml-auto text-sm font-medium capitalize text-muted">{mode}</span>
      </div>
      <div className="typing-viewport" data-active={active} onClick={() => input.current?.focus()}>
        <div ref={letters} className="typing-text" aria-hidden="true" />
        <div ref={caret} className="typing-caret" aria-hidden="true" />
        {engine.zen && !active && <span className="pointer-events-none absolute left-1 top-0 text-muted">Start writing…</span>}
        <textarea
          ref={input} className="typing-input" aria-label="Typing input" aria-describedby={description}
          autoCorrect="off" autoComplete="off" autoCapitalize="off" spellCheck={false}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          onPaste={event => event.preventDefault()} onDrop={event => event.preventDefault()}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
            if (event.key === 'Enter') event.preventDefault()
            if (event.key !== 'Backspace' && [...event.key].length !== 1) return
            event.preventDefault()
            press(event.key, event.code || event.key)
          }}
          onCompositionEnd={event => {
            for (const key of event.data) press(key)
            event.currentTarget.value = ''
          }}
          onInput={event => {
            const native = event.nativeEvent as InputEvent
            if (native.isComposing) return
            if (native.inputType === 'deleteContentBackward') press('Backspace')
            else if (native.inputType === 'insertText' || !native.inputType) {
              for (const key of event.currentTarget.value) press(key)
            }
            event.currentTarget.value = ''
          }}
        />
        <span id={description} className="sr-only">{instruction} {text}</span>
        {(!focused || submitted) && <div className="typing-cover" aria-hidden="true" />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-xs text-muted">{active ? instruction : 'Start typing to begin'}</p>
        {onRestart && (
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-xs text-muted lg:inline" aria-hidden="true"><kbd>Tab</kbd> + <kbd>Enter</kbd></span>
            <Button size="sm" variant="ghost" onClick={onRestart}><RotateCcw size={15} />Restart</Button>
            {engine.zen && <Button size="sm" onClick={() => finish(elapsed())} disabled={!active}>Finish</Button>}
          </div>
        )}
      </div>
      {submitted ? <span className="typing-refocus" role="status">Waiting for the server…</span>
        : !focused && <Button variant="secondary" className="typing-refocus" onClick={() => input.current?.focus()}>
          <Focus size={16} />Click here to focus
        </Button>}
    </Card>
  )
}
