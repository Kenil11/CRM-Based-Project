import { Clock3, Infinity, Quote, SlidersHorizontal, WholeWord } from 'lucide-react'
import { Button, Segmented } from '../../components/ui'
import { ruleLabels } from './settings'
import type { Mode, Settings } from './types'

const options = [
  { value: 'time', label: 'Time', icon: <Clock3 size={14} /> },
  { value: 'words', label: 'Words', icon: <WholeWord size={14} /> },
  { value: 'quote', label: 'Quote', icon: <Quote size={14} /> },
  { value: 'zen', label: 'Zen', icon: <Infinity size={14} /> },
] satisfies { value: Mode; label: string; icon: JSX.Element }[]

export function ModeBar({ settings, onChange, customize }: {
  settings: Settings
  onChange: (settings: Settings) => void
  customize: () => void
}) {
  const { mode, seconds, words, customText } = settings
  const time = mode === 'time'
  const value = time ? seconds : words
  const values = time ? [15, 30, 60, 120] : [10, 25, 50, 100]
  const summary = [customText && 'Custom text', ruleLabels(settings)].filter(Boolean).join(' · ')

  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <Segmented<Mode>
          label="Test mode" value={mode} options={options} className="typing-modes"
          onChange={(next) => onChange({ ...settings, mode: next, customText: '' })}
        />
        {(time || mode === 'words') && (
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label={time ? 'Duration in seconds' : 'Word count'}>
            {(values.includes(value) ? values : [...values, value]).map(n => (
              <Button key={n} size="sm" variant="ghost" aria-pressed={n === value}
                className="px-2.5 tabular-nums aria-pressed:bg-brand-soft aria-pressed:font-semibold aria-pressed:text-brand"
                onClick={() => onChange({ ...settings, [time ? 'seconds' : 'words']: n })}>
                {n}{time ? 's' : ''}
              </Button>
            ))}
          </div>
        )}
        <Button variant="secondary" size="sm" className="ml-auto" onClick={customize}><SlidersHorizontal size={14} />Customize</Button>
      </div>
      {summary && <p className="mt-3 text-xs text-muted">{summary}</p>}
    </div>
  )
}
