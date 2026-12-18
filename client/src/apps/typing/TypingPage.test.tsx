import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { queryClient } from '../../core/query'
import { resetCsrfForTests } from '../../core/api'
import { ToastProvider } from '../../core/toast'
import TypingPage from './TypingPage'
import type { Preset, Settings } from './types'

vi.mock('../../core/auth', () => ({
  useAuth: () => ({ user: { id: 'account', displayName: 'Test member', role: 'viewer' } })
}))

afterEach(() => {
  queryClient.clear()
  resetCsrfForTests()
  vi.restoreAllMocks()
})

function mount({ failStart = false, failSave = false } = {}) {
  const challenges: Settings[] = []
  const presets: Preset[] = []
  const submissions: unknown[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    const path = new URL(String(url)).pathname
    const data = JSON.parse(String(options?.body ?? '{}'))
    if (path.endsWith('/auth/csrf')) return Response.json({ csrfToken: 'test-token' })
    if (path.endsWith('/typing/attempts')) {
      challenges.push(data.settings)
      if (failStart && challenges.length === 1) {
        return Response.json({ error: { code: 'CONFLICT', message: 'Try later' } }, { status: 409 })
      }
      const { settings } = data
      const text = settings.mode === 'zen' ? '' : settings.customText || 'cat dog'
      return Response.json({ attemptId: String(challenges.length), text, seed: 42, settings })
    }
    if (path.endsWith('/typing/results')) {
      submissions.push(data)
      if (failSave) return Response.json({ error: { code: 'CONFLICT', message: 'Expired' } }, { status: 409 })
      return Response.json({ result: {
        wpm: 42, rawWpm: 42, correct: 7, incorrect: 0, extra: 0, missed: 0, graph: [48, 36],
        accuracy: 100, elapsedMs: 2000, personalBest: true, consistency: 85.71
      } })
    }
    if (path.endsWith('/typing/presets')) {
      if (options?.method === 'POST') {
        const preset = { ...data, id: '1' }
        presets.push(preset)
        return Response.json({ preset }, { status: 201 })
      }
      return Response.json({ items: presets })
    }
    return Response.json({ items: [] })
  })
  render(
    <MemoryRouter initialEntries={['/typing']}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider><TypingPage /></ToastProvider>
      </QueryClientProvider>
    </MemoryRouter>
  )
  return { challenges, presets, submissions }
}

const button = (name: string) => screen.getByRole('button', { name })
const input = () => screen.findByLabelText('Typing input')

it('AC-02 AC-06 AC-07 switches modes mid-run, posts one finite result, then starts Zen', async () => {
  const { submissions } = mount()
  const user = userEvent.setup()
  await input()
  expect(button('30s').getAttribute('aria-pressed')).toBe('true')
  for (const label of ['15s', '30s', '60s', '120s']) expect(button(label)).toBeTruthy()
  await user.keyboard('ca')
  await user.click(button('Words'))
  for (const label of ['10', '25', '50', '100']) expect(button(label)).toBeTruthy()
  await user.click(button('Quote'))
  await input()
  await user.keyboard('cat dog')
  expect(await screen.findByText('Personal best')).toBeTruthy()
  expect(screen.getByRole('img', { name: 'Typing speed by second' })).toBeTruthy()
  for (const label of ['Raw WPM', 'Accuracy', 'Consistency', 'Correct', 'Incorrect', 'Extra', 'Missed']) {
    expect(screen.getByText(label)).toBeTruthy()
  }
  expect(submissions).toHaveLength(1)
  expect(submissions[0]).not.toHaveProperty('wpm')
  await user.click(button('Zen'))
  await input()
  await user.keyboard('private')
  await user.click(button('Finish'))
  await waitFor(() => expect(submissions).toHaveLength(2))
  expect(JSON.stringify(submissions)).not.toContain('private')
})

it('AC-05 AC-06 validates, saves and restores a named preset with custom rules', async () => {
  const { challenges, presets } = mount()
  const user = userEvent.setup()
  await input()
  await user.click(button('Customize'))
  const custom = screen.getByLabelText('Custom text')
  fireEvent.change(custom, { target: { value: '   ' } })
  await user.click(button('Apply settings'))
  expect(screen.getByRole('dialog')).toBeTruthy()
  fireEvent.change(custom, { target: { value: 'cat dog' } })
  await user.click(screen.getByLabelText('No backspace'))
  await user.type(screen.getByLabelText('Preset name'), 'Practice')
  await user.click(button('Save preset'))
  expect(await screen.findByText('Preset saved')).toBeTruthy()
  expect(presets[0]).toMatchObject({ name: 'Practice', settings: { customText: 'cat dog', noBackspace: true } })
  await user.click(button('Cancel'))
  await user.click(button('Customize'))
  await user.click(await screen.findByRole('button', { name: 'Practice' }))
  await user.click(button('Apply settings'))
  await input()
  expect(challenges.at(-1)).toMatchObject({ mode: 'quote', customText: 'cat dog', noBackspace: true })
})

it('AC-08 AC-16 shows loading, retries a failed start and preserves results on a failed save', async () => {
  const user = userEvent.setup()
  mount({ failStart: true, failSave: true })
  expect(screen.getByText(/Preparing your test/)).toBeTruthy()
  await user.click(await screen.findByRole('button', { name: 'Try again' }))
  await input()
  await user.click(button('Quote'))
  await input()
  await user.keyboard('cat dog')
  expect((await screen.findByRole('alert')).textContent).toContain('Result not saved')
  expect(screen.getByRole('heading', { name: 'Results' })).toBe(document.activeElement)
  expect(button('Restart')).toBeTruthy()
})
