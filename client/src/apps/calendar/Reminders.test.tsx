import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { queryClient } from '../../core/query'
import { ToastProvider } from '../../core/toast'
import { Reminders } from './Reminders'

afterEach(() => { vi.restoreAllMocks(); queryClient.clear(); sessionStorage.clear() })

const soon = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
const event = (id: string, title: string, start: number, reminderMinutes: number | null) => ({
  id, title, notes: '', startsAt: soon(start), endsAt: soon(start + 30), allDay: false, color: 'blue', repeat: 'none', repeatUntil: null,
  reminderMinutes, owner: null, attendees: [], link: null, doneDays: [], skippedDays: [], canEdit: true,
})
const show = () => render(
  <MemoryRouter><QueryClientProvider client={queryClient}><ToastProvider><Reminders /></ToastProvider></QueryClientProvider></MemoryRouter>,
)

it('reminds once, and only when the reminder is due', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({
    items: [event('1', 'Due soon', 5, 10), event('2', 'Much later', 60, 10), event('3', 'No reminder', 5, null), event('4', 'Already began', -20, 10)],
  }), { headers: { 'content-type': 'application/json' } }))
  const first = show()
  expect(await screen.findByText('Due soon')).toBeTruthy()
  for (const title of ['Much later', 'No reminder', 'Already began']) expect(screen.queryByText(title)).toBeNull()
  first.unmount()
  show()
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(screen.queryByText('Due soon')).toBeNull()
})
