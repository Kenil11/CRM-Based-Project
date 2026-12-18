import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { AuthProvider } from '../../core/auth'
import { queryClient } from '../../core/query'
import { resetCsrfForTests } from '../../core/api'
import { ToastProvider } from '../../core/toast'

function CurrentRoute() {
  const { pathname, search } = useLocation()
  return <output>{pathname + search}</output>
}

function open(path = '/') {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async url => {
    const endpoint = new URL(String(url)).pathname
    if (endpoint.endsWith('/auth/me')) return Response.json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in.' } }, { status: 401 })
    if (endpoint.endsWith('/auth/csrf')) return Response.json({ csrfToken: 'test' })
    if (endpoint.endsWith('/dashboard')) return Response.json({ recentDocuments: [], pinnedNotes: [] })
    if (/\/auth\/(register|login)$/.test(endpoint)) {
      return Response.json({ user: { id: 'u1', displayName: 'Alex', role: 'viewer', email: 'alex@example.test', isActive: true } })
    }
    return Response.json({ items: [], pageInfo: { nextCursor: null }, unreadCount: 0 })
  })

  render(<MemoryRouter initialEntries={[path]}>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider><App /><CurrentRoute /></AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  </MemoryRouter>)
  return { user: userEvent.setup(), fetch }
}

afterEach(() => {
  vi.restoreAllMocks()
  queryClient.clear()
  resetCsrfForTests()
})

describe('Northstar public entry points', () => {
  it('works without WebGL, tours each tool, then returns to the introduction', async () => {
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: 'Take a tour' }))
    const strip = within(screen.getByRole('navigation', { name: 'Workspace tools' }))
    const tools = strip.getAllByRole('button')
    expect(tools).toHaveLength(5)
    for (const [index, tool] of tools.entries()) {
      expect(screen.getByRole('heading', { name: tool.textContent! })).toBeTruthy()
      expect(tool.getAttribute('aria-pressed')).toBe('true')
      await user.click(screen.getByRole('button', { name: index === tools.length - 1 ? 'Finish tour' : 'Next tool' }))
    }
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login')
    await user.click(strip.getByRole('button', { name: 'Documents' }))
    await user.click(screen.getByRole('link', { name: 'Open Documents' }))
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeTruthy()
  })

  it('slides between forms without reusing passwords, retaining the requested deep link and email', async () => {
    const { user, fetch } = open('/notes?tag=planning')
    const panel = await screen.findByRole('region', { name: 'Northstar workspace illustration' })
    await user.type(await screen.findByLabelText('Work email'), 'Alex@example.test')
    await user.type(screen.getByLabelText('Password'), 'a private draft')
    await user.click(screen.getByRole('button', { name: 'Show password' }))
    await user.click(screen.getByRole('link', { name: 'Create an account' }))
    expect(screen.getByRole('region', { name: 'Northstar workspace illustration' })).toBe(panel)
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Work email') as HTMLInputElement).value).toBe('Alex@example.test')
    await user.click(screen.getByRole('link', { name: 'Sign in' }))
    expect(screen.getByLabelText('Password').getAttribute('type')).toBe('password')
    await user.type(screen.getByLabelText('Password'), 'TestingExample!8')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('/notes?tag=planning')).toBeTruthy()
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/login$/), expect.objectContaining({
      method: 'POST', body: JSON.stringify({ email: 'alex@example.test', password: 'TestingExample!8' }),
    }))
  })

  it('validates new passwords locally and registers a member without accepting a role from the browser', async () => {
    const { user, fetch } = open('/register')
    await user.type(screen.getByLabelText('Full name'), ' Alex ')
    await user.type(screen.getByLabelText('Work email'), 'Alex@example.test')
    await user.type(screen.getByLabelText('Invite code'), ' invite-123 ')
    await user.type(screen.getByLabelText('Password'), 'simple')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByRole('alert').textContent).toContain('requirements')
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/auth/register'))).toBe(false)
    await user.clear(screen.getByLabelText('Password'))
    await user.type(screen.getByLabelText('Password'), 'TestingExample!8')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('/')).toBeTruthy()
    const request = fetch.mock.calls.find(([url]) => String(url).endsWith('/auth/register'))?.[1]
    expect(JSON.parse(String(request?.body))).toEqual({
      email: 'alex@example.test', displayName: 'Alex', password: 'TestingExample!8', inviteCode: 'invite-123',
    })
  })
})
