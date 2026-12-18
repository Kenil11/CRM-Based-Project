import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import LoginPage from './LoginPage'

vi.mock('../core/auth', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}))

describe('LoginPage accessibility', () => {
  it('associates the password label uniquely with the password input', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )
    const passwordInput = screen.getByLabelText('Password', { exact: true })
    expect(passwordInput.tagName).toBe('INPUT')
    expect(screen.getByRole('button', { name: 'Show password' })).toBeTruthy()
  })
})
