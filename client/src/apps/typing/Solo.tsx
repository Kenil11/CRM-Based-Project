import { useState, type RefObject } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import { Button, Card, ErrorState, LoadingState } from '../../components/ui'
import { api } from '../../core/api'
import { queryClient } from '../../core/query'
import { ModeBar } from './ModeBar'
import { Results } from './Results'
import { TypingSurface } from './TypingSurface'
import { SettingsDialog } from './SettingsDialog'
import type { KeyboardHandle } from './scenes'
import type { Attempt, Metrics, Result, Settings, Submission } from './types'

interface SoloProps {
  settings: Settings
  keyboard: RefObject<KeyboardHandle>
  change: (settings: Settings) => void
  history: () => void
}

export function Solo({ settings, keyboard, change, history }: SoloProps) {
  const [customizing, customize] = useState(false)
  const [run, setRun] = useState(0)
  const [local, setLocal] = useState<Metrics>()
  const attempt = useQuery({
    queryKey: ['typing-attempt', settings, run],
    queryFn: () => api<Attempt>('/typing/attempts', { method: 'POST', body: { settings } }),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
    staleTime: Infinity,
  })
  const save = useMutation({
    mutationFn: (body: Submission) => api<{ result: Result }>('/typing/results', { method: 'POST', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['typing-stats'] }),
  })
  function restart(next: Settings) {
    setLocal(undefined)
    save.reset()
    setRun(n => n + 1)
    change(next)
    customize(false)
  }
  const challenge = attempt.data
  return (
    <>
      <ModeBar settings={settings} onChange={restart} customize={() => customize(true)} />
      {local ? (
        <Results metrics={save.data?.result ?? local} best={save.data?.result.personalBest}>
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            {save.isError
              ? <p role="alert" className="mr-auto text-sm text-danger">Result not saved. {save.error.message}</p>
              : <p role="status" className="mr-auto text-sm text-muted">{save.isPending ? 'Saving…' : 'Saved to history'}</p>}
            <Button variant="secondary" onClick={history}>View history</Button>
            <Button onClick={() => restart(settings)}><RotateCcw size={16} />Restart</Button>
          </div>
        </Results>
      ) : attempt.isError ? (
        <Card><ErrorState title="Could not start the test" description={attempt.error.message} retry={() => void attempt.refetch()} /></Card>
      ) : !challenge ? (
        <Card className="grid min-h-80 place-items-center"><LoadingState label="Preparing your test" /></Card>
      ) : (
        <TypingSurface key={challenge.attemptId + run} settings={challenge.settings} text={challenge.text} keyboard={keyboard}
          onRestart={() => restart(settings)}
          onFinish={(engine, elapsedMs) => {
            setLocal(engine.metrics(elapsedMs))
            save.mutate({ attemptId: challenge.attemptId, elapsedMs, events: engine.events })
          }}
        />
      )}
      {customizing && <SettingsDialog settings={settings} onClose={() => customize(false)} apply={restart} />}
    </>
  )
}
