import { QueryClient } from '@tanstack/react-query'
import { ApiError } from './api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: (count, error) => {
        if (error instanceof ApiError && [400, 401, 403, 404, 409].includes(error.status)) return false
        return count < 2
      },
      refetchOnWindowFocus: false,
    },
    mutations: { retry: false },
  },
})

export const keys = {
  me: ['me'] as const,
  dashboard: ['dashboard'] as const,
  search: (q: string) => ['search', q] as const,
  notifications: ['notifications'] as const,
  documents: (filters: object) => ['documents', filters] as const,
  document: (id: string) => ['document', id] as const,
  versions: (id: string) => ['document', id, 'versions'] as const,
  comments: (id: string, status = 'open') => ['document', id, 'comments', status] as const,
  notes: (filters: object) => ['notes', filters] as const,
  note: (id: string) => ['note', id] as const,
  spreadsheets: (filters: object) => ['spreadsheets', filters] as const,
  spreadsheet: (id: string) => ['spreadsheet', id] as const,
  whiteboards: (filters: object) => ['whiteboards', filters] as const,
  whiteboard: (id: string) => ['whiteboard', id] as const,
}
