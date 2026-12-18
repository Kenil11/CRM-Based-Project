import { StrictMode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { AuthProvider } from '../../core/auth'
import { queryClient } from '../../core/query'
import { ThemeProvider } from '../../core/theme'
import { ToastProvider } from '../../core/toast'
import { appModules } from '../registry'

function openWorkspace(role: string) {
  const user = { id: 'u1', role, displayName: 'Avery', isActive: true, email: 'member@example.test' }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const path = new URL(String(url)).pathname
    if (path.endsWith('/auth/me')) return Response.json({ user })
    if (path.endsWith('/dashboard')) return Response.json({ recentDocuments: [], pinnedNotes: [] })
    if (path.endsWith('/auth/csrf')) return Response.json({ csrfToken: 'test' })
    return Response.json({ items: [], pageInfo: { nextCursor: null, hasNextPage: false }, unreadCount: 0 })
  })
  render(
    <StrictMode>
      <MemoryRouter initialEntries={['/']}>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <ToastProvider>
              <AuthProvider><App /></AuthProvider>
            </ToastProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </MemoryRouter>
    </StrictMode>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  queryClient.clear()
})

describe('AC-01 · protected workspace navigation', () => {
  it('keeps all existing single-click library routes and Home working', async () => {
    const user = userEvent.setup()
    openWorkspace('editor')
    await screen.findByRole('heading', { name: /Good .*Avery/ })
    for (const name of ['Documents', 'Sticky Notes', 'Spreadsheets', 'Whiteboards', 'Home']) {
      await user.click(screen.getByRole('link', { name }))
      const heading = name === 'Home' ? /Good .*Avery/ : name
      expect(await screen.findByRole('heading', { name: heading }, { timeout: 5000 })).toBeTruthy()
    }
  }, 15000)

  it.each(['admin', 'editor', 'viewer'])('offers the same typing destination to an authenticated %s', async (role) => {
    const user = userEvent.setup()
    openWorkspace(role)
    const name = 'Typing Test'
    const manifest = appModules.find((app) => app.label === name)
    expect(manifest?.routes[0]?.path).toBe('typing/*')
    expect(manifest?.commands[0]?.path).toBe('/typing')
    expect((await screen.findByRole('link', { name })).getAttribute('href')).toBe('/typing')
    await user.click(screen.getByRole('button', { name: 'Open app launcher' }))
    const launcher = within(screen.getByRole('dialog', { name: 'Apps' }))
    expect(launcher.getByRole('link', { name }).getAttribute('href')).toBe('/typing')
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Open search and commands' }))
    expect(screen.getByRole('option', { name: /Typing Test/i })).toBeTruthy()
  })
})
