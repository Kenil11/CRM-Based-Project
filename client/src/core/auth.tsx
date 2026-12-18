import { createContext, useContext, useMemo, type PropsWithChildren } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from './api'
import { keys, queryClient } from './query'
import type { User } from './types'

type Credentials = { email: string; password: string }
type Registration = Credentials & { displayName: string; inviteCode: string }

interface AuthContextValue {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (input: Registration) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: PropsWithChildren) {
  const location = useLocation()
  const navigate = useNavigate()
  const me = useQuery({
    queryKey: keys.me,
    queryFn: () => api<{ user: User }>('/auth/me'),
    retry: false
  })
  const authMutation = useMutation({
    mutationFn: (input: Credentials | Registration) => api<{ user: User }>(
      'inviteCode' in input ? '/auth/register' : '/auth/login', { method: 'POST', body: input }
    ),
    onSuccess: ({ user }) => {
      queryClient.setQueryData(keys.me, { user })
      const from = (location.state as { from?: string } | null)?.from ?? '/'
      navigate(from, { replace: true })
    }
  })
  const logoutMutation = useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST', body: {} }),
    onSettled: () => { queryClient.clear(); navigate('/login', { replace: true }) }
  })
  const value = useMemo<AuthContextValue>(() => ({
    user: me.data?.user ?? null,
    loading: me.isLoading,
    login: async (email, password) => { await authMutation.mutateAsync({ email, password }) },
    register: async (input) => { await authMutation.mutateAsync(input) },
    logout: async () => { await logoutMutation.mutateAsync() }
  }), [me.data, me.isLoading, authMutation, logoutMutation])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
