import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { History, Trophy } from 'lucide-react'
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, Segmented, Select } from '../../components/ui'
import { api } from '../../core/api'
import { useAuth } from '../../core/auth'
import { settingsLabel } from './settings'
import type { Result } from './types'

function ScoreTable({ title, path, practice, global = false }: {
  title: string
  path: string
  practice: () => void
  global?: boolean
}) {
  const { user } = useAuth()
  const scores = useQuery({
    queryKey: ['typing-stats', user?.id, path],
    queryFn: () => api<{ items: Result[] }>('/typing/' + path),
    staleTime: 0,
  })
  return (
    <Card className="overflow-hidden">
      <h2 className="px-5 pt-5 text-lg font-semibold">{title}</h2>
      {scores.isLoading ? <LoadingState label="Loading scores" />
        : scores.isError ? <ErrorState description={scores.error.message} retry={() => void scores.refetch()} />
        : !scores.data?.items.length ? (
          <EmptyState icon={global ? Trophy : History}
            title={global ? 'No qualifying scores yet' : 'No tests yet'}
            description={global ? 'Try a different period or set a score in a generated test.' : 'Finish a typing test to see your scores here.'}
            action={<Button onClick={practice}>Start a test</Button>} />
        ) : (
          <div role="region" aria-label={title} className="mt-4 overflow-x-auto" tabIndex={0}>
            <table className="w-full text-left text-sm tabular-nums">
              <thead className="bg-canvas text-xs text-muted">
                <tr>
                  {global && <th className="px-4 py-3" scope="col">Rank</th>}
                  <th className="px-4 py-3" scope="col">{global ? 'Name' : 'Date'}</th>
                  <th className="px-4 py-3" scope="col">Test</th>
                  <th className="px-4 py-3 text-right" scope="col">WPM</th>
                  <th className="px-4 py-3 text-right" scope="col">Accuracy</th>
                </tr>
              </thead>
              <tbody>
                {scores.data.items.map((r, index) => (
                  <tr key={r.id} className="border-t border-line">
                    {global && <td className="px-4 py-4 text-muted">{index + 1}</td>}
                    <th scope="row" className="min-w-32 max-w-64 break-words px-4 py-4 font-medium">
                      {global ? <>{r.displayName} {r.userId === user?.id && <Badge tone="brand">You</Badge>}</>
                        : <time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>}
                    </th>
                    <td className="min-w-32 px-4 py-4">
                      {settingsLabel(r.settings, r.custom)}
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs capitalize text-muted">
                        {r.source}
                        {!global && r.personalBest && <Badge tone="brand" className="normal-case">Personal best</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-right font-semibold">{Math.round(r.wpm)}</td>
                    <td className="px-4 py-4 text-right">{r.accuracy.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Card>
  )
}

export function Scoreboards({ global, practice }: { global: boolean; practice: () => void }) {
  const [mode, setMode] = useState('')
  const [period, setPeriod] = useState('all')
  const params = new URLSearchParams({ period })
  if (mode) params.set('mode', mode)
  return global ? (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Select value={mode} aria-label="Leaderboard mode" onChange={e => setMode(e.target.value)}>
          <option value="">All modes</option><option value="time">Time</option>
          <option value="words">Words</option><option value="quote">Quote</option>
        </Select>
        <Segmented label="Period" value={period} onChange={setPeriod} options={[
          { label: 'Daily', value: 'daily' }, { label: 'Weekly', value: 'weekly' }, { label: 'All time', value: 'all' },
        ]} />
      </div>
      <p className="text-sm text-muted">Best score per teammate. Daily covers 24 hours and weekly covers 7 days. Zen and custom texts stay private.</p>
      <ScoreTable title="Workspace leaderboard" path={'leaderboard?' + params} global practice={practice} />
    </div>
  ) : (
    <div className="space-y-5">
      <ScoreTable title="Personal bests" path="bests" practice={practice} />
      <ScoreTable title="Recent tests" path="history" practice={practice} />
    </div>
  )
}
