import { useMemo, useState } from 'react'
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Clock3, MessageSquare, Pencil, Plus, Reply, RotateCcw, Search, Trash2, UserPlus, X } from 'lucide-react'
import { api } from '../../core/api'
import { keys, queryClient } from '../../core/query'
import type { CommentMessage, CommentThread, DocumentDetail, Page, Share, User, Version } from '../../core/types'
import { Avatar, Badge, Button, EmptyState, IconButton, Input, InteractiveButton, LoadingState, Modal, Segmented, Select } from '../../components/ui'
import { cn, relativeTime } from '../../lib/utils'
import { useToast } from '../../core/toast'

function MentionSuggestions({
  documentId,
  value,
  onPick,
}: {
  documentId: string
  value: string
  onPick: (user: User) => void
}) {
  const mentionTerm = value.match(/@([^@\n]{1,60})$/)?.[1]?.trim() ?? ''
  const mentionUsers = useQuery({
    queryKey: ['directory', 'mentions', documentId, mentionTerm],
    queryFn: () => api<{ items: User[] }>(`/directory/users?search=${encodeURIComponent(mentionTerm)}&resourceType=document&resourceId=${documentId}`),
    enabled: mentionTerm.length > 0,
  })
  if (!mentionTerm || !mentionUsers.data?.items.length) return null
  return (
    <div className="mt-1.5 rounded-lg border border-line bg-panel p-1 shadow-float">
      {mentionUsers.data.items.slice(0, 5).map((person) => (
        <InteractiveButton
          key={person.id}
          hoverScale={1}
          tapScale={0.99}
          onClick={() => onPick(person)}
          className="flex w-full items-center gap-2 rounded-md p-2 text-left text-xs hover:bg-canvas"
        >
          <Avatar name={person.displayName} src={person.avatarUrl} className="size-6" />
          <span className="truncate font-medium">{person.displayName}</span>
          <span className="ml-auto truncate text-muted">{person.email}</span>
        </InteractiveButton>
      ))}
    </div>
  )
}

export function CommentsPanel({
  documentId,
  open,
  onClose,
  selection,
  createAnchor,
  orphanedThreadIds,
  activeThreadId,
  onSelectThread,
}: {
  documentId: string
  open: boolean
  onClose: () => void
  selection: string
  createAnchor: () => { startRelativePosition: string; endRelativePosition: string; quote: string } | null
  orphanedThreadIds: Set<string>
  activeThreadId: string | null
  onSelectThread: (threadId: string) => void
}) {
  const [status, setStatus] = useState<'open' | 'resolved'>('open')
  const [body, setBody] = useState('')
  const [mentionUserIds, setMentionUserIds] = useState<string[]>([])
  const toast = useToast()

  const comments = useInfiniteQuery({
    queryKey: [...keys.comments(documentId, status), 'infinite'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ status, limit: '50' })
      if (pageParam) qs.set('cursor', pageParam)
      return api<Page<CommentThread>>(`/documents/${documentId}/comments?${qs}`)
    },
    getNextPageParam: (lastPage) => lastPage.pageInfo.nextCursor ?? undefined,
    enabled: open,
  })

  const threads = useMemo(
    () => comments.data?.pages.flatMap((page) => page.items) ?? [],
    [comments.data],
  )

  const invalidateComments = () => queryClient.invalidateQueries({ queryKey: ['document', documentId, 'comments'] })

  const add = useMutation({
    mutationFn: () => {
      const anchor = createAnchor()
      if (!anchor) throw new Error('Select some document text first.')
      return api(`/documents/${documentId}/comments`, { method: 'POST', body: { anchor, body: body.trim(), mentionUserIds } })
    },
    onSuccess: () => {
      setBody('')
      setMentionUserIds([])
      void invalidateComments()
      toast.push({ title: 'Comment added' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not add comment', description: error.message, tone: 'error' }),
  })

  const resolve = useMutation({
    mutationFn: ({ thread, resolved }: { thread: CommentThread; resolved: boolean }) => api(`/documents/${documentId}/comments/${thread.id}/resolve`, { method: 'POST', body: { resolved } }),
    onSuccess: (_, variables) => {
      void invalidateComments()
      toast.push({ title: variables.resolved ? 'Thread resolved' : 'Thread reopened' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not update thread', description: error.message, tone: 'error' }),
  })

  const reply = useMutation({
    mutationFn: ({ threadId, body, mentions }: { threadId: string; body: string; mentions: string[] }) =>
      api(`/documents/${documentId}/comments/${threadId}/replies`, { method: 'POST', body: { body, mentionUserIds: mentions } }),
    onSuccess: () => {
      void invalidateComments()
      toast.push({ title: 'Reply added' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not post reply', description: error.message, tone: 'error' }),
  })

  const editMessage = useMutation({
    mutationFn: ({ threadId, messageId, body, mentions }: { threadId: string; messageId: string; body: string; mentions: string[] }) =>
      api(`/documents/${documentId}/comments/${threadId}/messages/${messageId}`, { method: 'PATCH', body: { body, mentionUserIds: mentions } }),
    onSuccess: () => {
      void invalidateComments()
      toast.push({ title: 'Comment updated' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not edit comment', description: error.message, tone: 'error' }),
  })

  const deleteMessage = useMutation({
    mutationFn: ({ threadId, messageId }: { threadId: string; messageId: string }) =>
      api(`/documents/${documentId}/comments/${threadId}/messages/${messageId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void invalidateComments()
      toast.push({ title: 'Comment deleted' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not delete comment', description: error.message, tone: 'error' }),
  })

  if (!open) return null

  return (
    <aside className="absolute inset-y-0 right-0 z-30 flex w-[23rem] max-w-[calc(100vw-1rem)] shrink-0 flex-col border-l border-line bg-panel shadow-float no-print lg:static lg:shadow-none" aria-label="Comments">
      <header className="flex items-center justify-between border-b border-line p-4">
        <div>
          <h2 className="font-semibold">Comments</h2>
          <p className="text-xs text-muted">Discuss selected text</p>
        </div>
        <IconButton label="Close comments" onClick={onClose}><X className="size-4" /></IconButton>
      </header>
      <div className="border-b border-line p-3">
        <Segmented
          label="Comment status filter"
          value={status}
          onChange={setStatus}
          className="w-full"
          options={[
            { value: 'open', label: 'open' },
            { value: 'resolved', label: 'resolved' },
          ]}
        />
      </div>
      <div className="flex-1 space-y-3 overflow-auto p-3">
        {comments.isLoading ? (
          <LoadingState />
        ) : threads.length ? (
          <>
            {threads.map((thread) => (
              <Thread
                key={thread.id}
                documentId={documentId}
                thread={thread}
                orphaned={orphanedThreadIds.has(thread.id)}
                active={activeThreadId === thread.id}
                onSelect={() => onSelectThread(thread.id)}
                onReply={(messageBody, mentions) => reply.mutate({ threadId: thread.id, body: messageBody, mentions })}
                onEdit={(messageId, messageBody, mentions) => editMessage.mutate({ threadId: thread.id, messageId, body: messageBody, mentions })}
                onDelete={(messageId) => deleteMessage.mutate({ threadId: thread.id, messageId })}
                onResolve={() => resolve.mutate({ thread, resolved: !thread.resolvedAt })}
              />
            ))}
            {comments.hasNextPage && (
              <div className="pt-1 text-center">
                <Button size="sm" variant="ghost" disabled={comments.isFetchingNextPage} onClick={() => void comments.fetchNextPage()}>
                  {comments.isFetchingNextPage ? 'Loading…' : 'Load more comments'}
                </Button>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            icon={MessageSquare}
            title={`No ${status} comments`}
            description={status === 'open' ? 'Select text and start a focused conversation.' : 'Resolved discussions will appear here.'}
          />
        )}
      </div>
      {status === 'open' && (
        <form className="relative border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (body.trim()) add.mutate() }}>
          <p className="mb-2 line-clamp-2 rounded-lg bg-canvas p-2 text-xs text-muted">
            {selection ? `“${selection}”` : 'Select text in the document to anchor a comment.'}
          </p>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={5000}
            placeholder="Add a comment… Use @ to mention"
            aria-label="New comment"
            className="min-h-20 w-full resize-none rounded-lg border border-line bg-panel p-2.5 text-sm outline-none focus:border-brand"
          />
          <MentionSuggestions
            documentId={documentId}
            value={body}
            onPick={(person) => {
              setBody((current) => current.replace(/@([^@\n]{1,60})$/, `@${person.displayName} `))
              setMentionUserIds((ids) => ids.includes(person.id) ? ids : [...ids, person.id])
            }}
          />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[10px] text-muted">{mentionUserIds.length ? `${mentionUserIds.length} mentioned` : 'Type @name to notify someone'}</span>
            <Button size="sm" type="submit" disabled={!selection || !body.trim() || add.isPending}>Comment</Button>
          </div>
        </form>
      )}
    </aside>
  )
}

function Thread({
  documentId,
  thread,
  orphaned,
  active,
  onSelect,
  onReply,
  onEdit,
  onDelete,
  onResolve,
}: {
  documentId: string
  thread: CommentThread
  orphaned: boolean
  active: boolean
  onSelect: () => void
  onReply: (body: string, mentionUserIds: string[]) => void
  onEdit: (messageId: string, body: string, mentionUserIds: string[]) => void
  onDelete: (messageId: string) => void
  onResolve: () => void
}) {
  const [replyText, setReplyText] = useState('')
  const [replyMentions, setReplyMentions] = useState<string[]>([])
  const [showReply, setShowReply] = useState(false)
  const [editing, setEditing] = useState<CommentMessage | null>(null)
  const [editText, setEditText] = useState('')
  const [editMentions, setEditMentions] = useState<string[]>([])

  return (
    <article
      className={cn(
        'rounded-xl border border-line p-3 transition-colors',
        active && 'border-brand bg-brand-soft/20',
      )}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <InteractiveButton
          onClick={onSelect}
          className="min-w-0 flex-1 rounded border-l-2 border-brand pl-2 text-left text-xs italic text-muted hover:text-ink"
        >
          “{thread.anchor.quote}”
        </InteractiveButton>
        {orphaned && (
          <Badge tone="warning" className="shrink-0 gap-1">
            <AlertCircle className="size-3" />
            Text removed
          </Badge>
        )}
      </div>
      {thread.messages.map((message) => (
        <div key={message.id} className="mb-3 flex gap-2">
          <Avatar name={message.author?.displayName ?? 'Member'} src={message.author?.avatarUrl} className="size-7" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <p className="truncate text-xs font-semibold">
                {message.author?.displayName ?? 'Member'}{' '}
                <span className="font-normal text-muted">· {relativeTime(message.createdAt)}</span>
                {message.editedAt && !message.deletedAt && <span className="ml-1 font-normal text-muted">(edited)</span>}
              </p>
              {!message.deletedAt && (message.canEdit || message.canDelete) && (
                <div className="flex shrink-0 items-center gap-0.5">
                  {message.canEdit && (
                    <IconButton
                      label="Edit message"
                      className="size-6"
                      onClick={() => {
                        setEditing(message)
                        setEditText(message.body)
                        setEditMentions(message.mentionUserIds)
                      }}
                    >
                      <Pencil className="size-3" />
                    </IconButton>
                  )}
                  {message.canDelete && (
                    <IconButton
                      label="Delete message"
                      className="size-6 text-danger"
                      onClick={() => onDelete(message.id)}
                    >
                      <Trash2 className="size-3" />
                    </IconButton>
                  )}
                </div>
              )}
            </div>
            {editing?.id === message.id ? (
              <form
                className="mt-1.5"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (editText.trim()) {
                    onEdit(message.id, editText.trim(), editMentions)
                    setEditing(null)
                  }
                }}
              >
                <textarea
                  autoFocus
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  maxLength={5000}
                  className="w-full rounded-lg border border-line bg-canvas p-2 text-sm"
                />
                <MentionSuggestions
                  documentId={documentId}
                  value={editText}
                  onPick={(person) => {
                    setEditText((current) => current.replace(/@([^@\n]{1,60})$/, `@${person.displayName} `))
                    setEditMentions((ids) => ids.includes(person.id) ? ids : [...ids, person.id])
                  }}
                />
                <div className="mt-1.5 flex gap-1.5">
                  <Button size="sm" type="submit" disabled={!editText.trim()}>Save</Button>
                  <Button size="sm" type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                </div>
              </form>
            ) : (
              <p className="mt-1 whitespace-pre-wrap text-sm leading-5">
                {message.deletedAt ? <em className="text-muted">Message deleted</em> : message.body}
              </p>
            )}
          </div>
        </div>
      ))}
      {showReply && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (replyText.trim()) {
              onReply(replyText.trim(), replyMentions)
              setReplyText('')
              setReplyMentions([])
              setShowReply(false)
            }
          }}
        >
          <textarea
            autoFocus
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            maxLength={5000}
            className="w-full rounded-lg border border-line bg-canvas p-2 text-sm"
            placeholder="Write a reply… Use @ to mention"
          />
          <MentionSuggestions
            documentId={documentId}
            value={replyText}
            onPick={(person) => {
              setReplyText((current) => current.replace(/@([^@\n]{1,60})$/, `@${person.displayName} `))
              setReplyMentions((ids) => ids.includes(person.id) ? ids : [...ids, person.id])
            }}
          />
          <div className="mt-2 flex gap-1.5">
            <Button size="sm" type="submit" disabled={!replyText.trim()}>Reply</Button>
            <Button size="sm" type="button" variant="ghost" onClick={() => setShowReply(false)}>Cancel</Button>
          </div>
        </form>
      )}
      <div className="mt-2 flex gap-1 border-t border-line pt-2">
        <Button variant="ghost" size="sm" onClick={() => setShowReply(!showReply)}>
          <Reply className="size-3.5" />
          Reply
        </Button>
        {thread.canResolve && (
          <Button variant="ghost" size="sm" onClick={onResolve}>
            {thread.resolvedAt ? <RotateCcw className="size-3.5" /> : <CheckCircle2 className="size-3.5" />}
            {thread.resolvedAt ? 'Reopen' : 'Resolve'}
          </Button>
        )}
      </div>
    </article>
  )
}

export function VersionsPanel({
  documentId,
  canRestore,
  open,
  onClose,
  onRestored,
}: {
  documentId: string
  canRestore: boolean
  open: boolean
  onClose: () => void
  onRestored: () => void
}) {
  const [name, setName] = useState('')
  const [preview, setPreview] = useState<{ version: Version; html: string } | null>(null)
  const toast = useToast()

  const versions = useInfiniteQuery({
    queryKey: keys.versions(documentId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ limit: '50' })
      if (pageParam) qs.set('cursor', pageParam)
      return api<Page<Version>>(`/documents/${documentId}/versions?${qs}`)
    },
    getNextPageParam: (lastPage) => lastPage.pageInfo.nextCursor ?? undefined,
    enabled: open,
  })

  const versionItems = useMemo(
    () => versions.data?.pages.flatMap((page) => page.items) ?? [],
    [versions.data],
  )

  const add = useMutation({
    mutationFn: () => api(`/documents/${documentId}/versions`, { method: 'POST', body: { name: name.trim() } }),
    onSuccess: () => {
      setName('')
      void queryClient.invalidateQueries({ queryKey: keys.versions(documentId) })
      toast.push({ title: 'Named version created' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not save version', description: error.message, tone: 'error' }),
  })

  const restore = useMutation({
    mutationFn: (versionId: string) => api(`/documents/${documentId}/versions/${versionId}/restore`, { method: 'POST', body: {} }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.versions(documentId) })
      void queryClient.invalidateQueries({ queryKey: keys.document(documentId) })
      onRestored()
      setPreview(null)
      toast.push({ title: 'Version restored', description: 'All collaborators will reconnect to the restored content.' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not restore version', description: error.message, tone: 'error' }),
  })

  async function openPreview(version: Version) {
    try {
      const data = await api<{ version: Version; previewHtml: string }>(`/documents/${documentId}/versions/${version.id}`)
      setPreview({ version: data.version, html: wrapPreviewHtml(data.previewHtml) })
    } catch (error) {
      toast.push({ title: 'Could not open preview', description: error instanceof Error ? error.message : 'Try again.', tone: 'error' })
    }
  }

  if (!open) return null

  return (
    <aside className="absolute inset-y-0 right-0 z-30 flex w-[23rem] max-w-[calc(100vw-1rem)] shrink-0 flex-col border-l border-line bg-panel shadow-float no-print lg:static lg:shadow-none" aria-label="Version history">
      <header className="flex items-center justify-between border-b border-line p-4">
        <div>
          <h2 className="font-semibold">Version history</h2>
          <p className="text-xs text-muted">Review and restore earlier work</p>
        </div>
        <IconButton label="Close version history" onClick={onClose}><X className="size-4" /></IconButton>
      </header>
      {canRestore && (
        <form className="flex gap-2 border-b border-line p-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate() }}>
          <Input maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this version" />
          <Button size="sm" type="submit" disabled={!name.trim() || add.isPending}><Plus className="size-4" />Save</Button>
        </form>
      )}
      <div className="flex-1 overflow-auto p-3">
        {versions.isLoading ? (
          <LoadingState />
        ) : versionItems.length ? (
          <div className="relative space-y-2 before:absolute before:bottom-6 before:left-4 before:top-6 before:w-px before:bg-line">
            {versionItems.map((version) => (
              <InteractiveButton
                key={version.id}
                hoverY={-1}
                hoverScale={1}
                onClick={() => void openPreview(version)}
                className="relative flex w-full gap-3 rounded-xl border border-line bg-panel p-3 text-left transition-colors hover:border-brand/30 hover:bg-canvas"
              >
                <span className="z-10 grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><Clock3 className="size-3.5" /></span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">
                    {version.name ?? (version.kind === 'automatic' ? 'Automatic save' : 'Before restore')}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">{relativeTime(version.createdAt)} · {version.wordCount} words</span>
                  {version.createdBy && <span className="text-xs text-muted">by {version.createdBy.displayName}</span>}
                </span>
              </InteractiveButton>
            ))}
            {versions.hasNextPage && (
              <div className="pt-2 text-center">
                <Button size="sm" variant="ghost" disabled={versions.isFetchingNextPage} onClick={() => void versions.fetchNextPage()}>
                  {versions.isFetchingNextPage ? 'Loading…' : 'Load older versions'}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <EmptyState icon={Clock3} title="No versions yet" description="Automatic snapshots will appear as the document changes." />
        )}
      </div>
      <Modal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview?.version.name ?? 'Version preview'}
        size="lg"
        footer={canRestore && <Button onClick={() => preview && restore.mutate(preview.version.id)} disabled={restore.isPending}><RotateCcw className="size-4" />Restore this version</Button>}
      >
        <iframe title="Read-only version preview" sandbox="" srcDoc={preview?.html ?? ''} className="h-[60vh] w-full rounded-lg border border-line bg-white" />
      </Modal>
    </aside>
  )
}

function wrapPreviewHtml(bodyHtml: string) {
  return `<!doctype html><html><head><style>body{font-family:system-ui,-apple-system,sans-serif;color:#172033;line-height:1.6;padding:24px;margin:0}table{width:100%;border-collapse:collapse;margin:12px 0}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}th{background:#f1f5f9}blockquote{border-left:3px solid #8b7ef5;margin:12px 0;padding-left:12px;color:#475569}pre{background:#182033;color:#edf2ff;padding:12px;border-radius:8px;overflow:auto}img{max-width:100%;height:auto}</style></head><body>${bodyHtml || '<p><em>Empty document</em></p>'}</body></html>`
}

export function ShareDialog({ document, open, onClose }: { document: DocumentDetail; open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [permission, setPermission] = useState<'editor' | 'viewer'>('viewer')
  const toast = useToast()

  const directory = useQuery({
    queryKey: ['directory', 'share', query],
    queryFn: () => api<{ items: User[] }>(`/directory/users?search=${encodeURIComponent(query)}`),
    enabled: open && query.trim().length > 0,
  })
  const shares = useQuery({
    queryKey: ['document', document.id, 'shares'],
    queryFn: () => api<{ items: Share[] }>(`/documents/${document.id}/shares`),
    enabled: open,
  })
  const update = useMutation({
    mutationFn: ({ action, userId, nextPermission }: { action: 'add' | 'change' | 'remove'; userId: string; nextPermission?: 'editor' | 'viewer' }) =>
      action === 'remove'
        ? api(`/documents/${document.id}/shares/${userId}`, { method: 'DELETE' })
        : action === 'change'
          ? api(`/documents/${document.id}/shares/${userId}`, { method: 'PATCH', body: { permission: nextPermission } })
          : api(`/documents/${document.id}/shares`, { method: 'POST', body: { userId, permission: nextPermission } }),
    onSuccess: () => {
      setQuery('')
      void queryClient.invalidateQueries({ queryKey: ['document', document.id, 'shares'] })
      void queryClient.invalidateQueries({ queryKey: keys.document(document.id) })
      toast.push({ title: 'Sharing updated' })
    },
    onError: (error: Error) => toast.push({ title: 'Could not update access', description: error.message, tone: 'error' }),
  })

  return (
    <Modal open={open} onClose={onClose} title={`Share “${document.title}”`} description="Invite people from your organization and choose what they can do." size="lg">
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
                onClick={() => update.mutate({ action: 'add', userId: person.id, nextPermission: permission })}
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
            <p className="p-4 text-center text-sm text-muted">No eligible people found.</p>
          )}
        </div>
      )}
      <div className="mt-6">
        <h3 className="text-sm font-semibold">People with access</h3>
        <div className="mt-2 divide-y divide-line">
          {document.owner && <Person user={document.owner} label="Owner" />}
          {shares.data?.items.map((share) => (
            <div key={share.user.id} className="flex items-center gap-3 py-3">
              <Avatar name={share.user.displayName} src={share.user.avatarUrl} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{share.user.displayName}</p>
                <p className="truncate text-xs text-muted">{share.user.email}</p>
              </div>
              <Select value={share.permission} onChange={(e) => update.mutate({ action: 'change', userId: share.user.id, nextPermission: e.target.value as 'editor' | 'viewer' })}>
                <option value="editor">Can edit</option>
                <option value="viewer">Can view</option>
              </Select>
              <IconButton label={`Remove ${share.user.displayName}`} onClick={() => update.mutate({ action: 'remove', userId: share.user.id })}>
                <X className="size-4" />
              </IconButton>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

function Person({ user, label }: { user: User; label: string }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <Avatar name={user.displayName} src={user.avatarUrl} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{user.displayName}</p>
        <p className="truncate text-xs text-muted">{user.email}</p>
      </div>
      <Badge>{label}</Badge>
    </div>
  )
}
