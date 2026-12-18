import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Search, UserPlus, X } from 'lucide-react'
import { api } from '../../core/api'
import { keys, queryClient } from '../../core/query'
import type { Share, SpreadsheetDetail, User } from '../../core/types'
import { useToast } from '../../core/toast'
import { Avatar, Badge, IconButton, Input, InteractiveButton, LoadingState, Modal, Select } from '../../components/ui'

export function SpreadsheetShareDialog({
  spreadsheet,
  open,
  onClose,
}: {
  spreadsheet: SpreadsheetDetail
  open: boolean
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [permission, setPermission] = useState<'editor' | 'viewer'>('viewer')
  const toast = useToast()

  const directory = useQuery({
    queryKey: ['directory', 'spreadsheet-share', query],
    queryFn: () => api<{ items: User[] }>(`/directory/users?search=${encodeURIComponent(query)}`),
    enabled: open && query.trim().length > 0,
  })
  const shares = useQuery({
    queryKey: ['spreadsheet', spreadsheet.id, 'shares'],
    queryFn: () => api<{ items: Share[] }>(`/spreadsheets/${spreadsheet.id}/shares`),
    enabled: open,
  })
  const update = useMutation({
    mutationFn: ({ action, userId, next }: { action: 'add' | 'change' | 'remove'; userId: string; next?: 'editor' | 'viewer' }) =>
      action === 'remove'
        ? api(`/spreadsheets/${spreadsheet.id}/shares/${userId}`, { method: 'DELETE' })
        : action === 'change'
          ? api(`/spreadsheets/${spreadsheet.id}/shares/${userId}`, { method: 'PATCH', body: { permission: next } })
          : api(`/spreadsheets/${spreadsheet.id}/shares`, { method: 'POST', body: { userId, permission: next } }),
    onSuccess: () => {
      setQuery('')
      void queryClient.invalidateQueries({ queryKey: ['spreadsheet', spreadsheet.id, 'shares'] })
      void queryClient.invalidateQueries({ queryKey: keys.spreadsheet(spreadsheet.id) })
      void queryClient.invalidateQueries({ queryKey: ['spreadsheets'] })
      toast.push({ title: 'Spreadsheet sharing updated' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not update access', description: error.message, tone: 'error' }),
  })

  return (
    <Modal open={open} onClose={onClose} title="Share spreadsheet" description="Invite teammates to view or edit cells." size="lg">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 size-4 text-muted" />
          <Input className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or email" />
        </div>
        <Select value={permission} onChange={(e) => setPermission(e.target.value as 'editor' | 'viewer')}>
          <option value="editor">Can edit</option>
          <option value="viewer">Can view</option>
        </Select>
      </div>
      {query && (
        <div className="mt-2 rounded-xl border border-line p-2">
          {directory.isLoading ? (
            <LoadingState />
          ) : directory.data?.items.length ? (
            directory.data.items.map((person) => (
              <InteractiveButton
                key={person.id}
                hoverScale={1}
                tapScale={0.99}
                onClick={() => update.mutate({ action: 'add', userId: person.id, next: permission })}
                className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-canvas"
              >
                <Avatar name={person.displayName} src={person.avatarUrl} />
                <span>
                  <span className="block text-sm font-medium">{person.displayName}</span>
                  <span className="block text-xs text-muted">{person.email}</span>
                </span>
                <UserPlus className="ml-auto size-4 text-muted" />
              </InteractiveButton>
            ))
          ) : (
            <p className="p-4 text-center text-sm text-muted">No matching people found.</p>
          )}
        </div>
      )}
      <h3 className="mb-2 mt-6 text-sm font-semibold">People with access</h3>
      {spreadsheet.owner && (
        <div className="flex items-center gap-3 border-b border-line py-3">
          <Avatar name={spreadsheet.owner.displayName} src={spreadsheet.owner.avatarUrl} />
          <div className="flex-1">
            <p className="text-sm font-medium">{spreadsheet.owner.displayName}</p>
            <p className="text-xs text-muted">{spreadsheet.owner.email}</p>
          </div>
          <Badge>Owner</Badge>
        </div>
      )}
      {shares.data?.items.map((share) => (
        <div key={share.user.id} className="flex items-center gap-3 border-b border-line py-3">
          <Avatar name={share.user.displayName} src={share.user.avatarUrl} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{share.user.displayName}</p>
            <p className="truncate text-xs text-muted">{share.user.email}</p>
          </div>
          <Select value={share.permission} onChange={(e) => update.mutate({ action: 'change', userId: share.user.id, next: e.target.value as 'editor' | 'viewer' })}>
            <option value="editor">Can edit</option>
            <option value="viewer">Can view</option>
          </Select>
          <IconButton label={`Remove ${share.user.displayName}`} onClick={() => update.mutate({ action: 'remove', userId: share.user.id })}>
            <X className="size-4" />
          </IconButton>
        </div>
      ))}
    </Modal>
  )
}
