import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { queryClient } from '../core/query'
import { ThemeProvider } from '../core/theme'
import { ToastProvider } from '../core/toast'
import Shell from './Shell'

vi.mock('../core/auth', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      email: 'admin@northstar.test',
      displayName: 'Avery Admin',
      role: 'admin',
      avatarUrl: null,
      isActive: true,
    },
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}))

describe('Shell single-click navbar navigation', () => {
  beforeEach(() => {
    queryClient.clear()
    vi.restoreAllMocks()
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [], pageInfo: { nextCursor: null, hasNextPage: false }, unreadCount: 0 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
  })

  it('switches across routes on single click without leaving content hidden', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/documents']}>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <ToastProvider>
              <Routes>
                <Route element={<Shell />}>
                  <Route index element={<h1>Home Dashboard</h1>} />
                  <Route path="documents/*" element={<h1>Documents Library</h1>} />
                  <Route path="notes/*" element={<h1>Sticky Notes Board</h1>} />
                </Route>
              </Routes>
            </ToastProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Documents Library' })).toBeTruthy()
    await user.click(screen.getByRole('link', { name: 'Sticky Notes' }))
    expect(screen.getByRole('heading', { name: 'Sticky Notes Board' })).toBeTruthy()
    await user.click(screen.getByRole('link', { name: 'Home' }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Home Dashboard' })).toBeTruthy()
    })
  })
})
