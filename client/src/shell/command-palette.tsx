import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { CalendarDays, FileText, Home, PenTool, Search, StickyNote, Table2 } from 'lucide-react'
import { api } from '../core/api'
import { useAuth } from '../core/auth'
import { Button, Input, InteractiveButton, Modal, Skeleton } from '../components/ui'
import type { PageInfo } from '../core/types'
import { cn } from '../lib/utils'
import { appModules } from '../apps/registry'

type SearchResult =
  | { type: 'document'; id: string; title: string; excerpt: string; updatedAt: string }
  | { type: 'note'; id: string; excerpt: string; color: string; updatedAt: string }
  | { type: 'spreadsheet'; id: string; title: string; excerpt: string; updatedAt: string }
  | { type: 'whiteboard'; id: string; title: string; excerpt: string; updatedAt: string }
  | { type: 'event'; id: string; title: string; excerpt: string; startsAt: string; allDay: boolean; updatedAt: string }

type PaletteItem = { group: 'Documents' | 'Whiteboards' | 'Spreadsheets' | 'Sticky Notes' | 'Calendar' | 'Commands'; title: string; subtitle?: string; path: string; icon: typeof Home }

export function CommandPalette({ open, onClose, onNavigate }: { open: boolean; onClose: () => void; onNavigate: (path: string) => void }) {
  const { user } = useAuth()
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setDebounced('')
      setActive(0)
      window.setTimeout(() => input.current?.focus(), 10)
    }
  }, [open])

  const result = useInfiniteQuery({
    queryKey: ['search', 'palette', debounced],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ q: debounced, types: 'document,note,spreadsheet,whiteboard,event', limit: '12' })
      if (pageParam) qs.set('cursor', pageParam)
      return api<{ items: SearchResult[]; pageInfo: PageInfo }>(`/search?${qs}`)
    },
    getNextPageParam: (lastPage) => lastPage.pageInfo.nextCursor ?? undefined,
    enabled: open && debounced.length > 0,
  })

  const quick = useMemo<PaletteItem[]>(() => [
    { group: 'Commands', title: 'Home', path: '/', icon: Home },
    ...appModules
      .filter((app) => !user || app.roles.includes(user.role))
      .flatMap((app) => app.commands.map((command) => ({ group: 'Commands' as const, title: command.label, path: command.path, icon: app.icon }))),
  ], [user])

  const items = useMemo<PaletteItem[]>(() => {
    if (!debounced) return quick
    const allResults = result.data?.pages.flatMap((page) => page.items) ?? []
    const docItems: PaletteItem[] = allResults
      .filter((item): item is Extract<SearchResult, { type: 'document' }> => item.type === 'document')
      .map((item) => ({
        group: 'Documents',
        title: item.title,
        subtitle: item.excerpt,
        path: `/documents/${item.id}/edit`,
        icon: FileText,
      }))
    const sheetItems: PaletteItem[] = allResults
      .filter((item): item is Extract<SearchResult, { type: 'spreadsheet' }> => item.type === 'spreadsheet')
      .map((item) => ({
        group: 'Spreadsheets',
        title: item.title,
        subtitle: item.excerpt,
        path: `/spreadsheets/${item.id}/edit`,
        icon: Table2,
      }))
    const boardItems: PaletteItem[] = allResults
      .filter((item): item is Extract<SearchResult, { type: 'whiteboard' }> => item.type === 'whiteboard')
      .map((item) => ({
        group: 'Whiteboards',
        title: item.title,
        subtitle: item.excerpt,
        path: `/whiteboards/${item.id}/edit`,
        icon: PenTool,
      }))
    const noteItems: PaletteItem[] = allResults
      .filter((item): item is Extract<SearchResult, { type: 'note' }> => item.type === 'note')
      .map((item) => ({
        group: 'Sticky Notes',
        title: item.excerpt || 'Untitled note',
        subtitle: item.excerpt,
        path: `/notes?open=${item.id}`,
        icon: StickyNote,
      }))
    const eventItems: PaletteItem[] = allResults
      .filter((item): item is Extract<SearchResult, { type: 'event' }> => item.type === 'event')
      .map((item) => ({
        group: 'Calendar',
        title: item.title,
        subtitle: new Date(item.startsAt).toLocaleString([], item.allDay ? { dateStyle: 'medium', timeZone: 'UTC' } : { dateStyle: 'medium', timeStyle: 'short' }),
        path: `/calendar?event=${item.id}`,
        icon: CalendarDays,
      }))
    return [...docItems, ...boardItems, ...sheetItems, ...noteItems, ...eventItems]
  }, [debounced, quick, result.data])

  const grouped = useMemo(() => {
    const groups: Array<{ label: PaletteItem['group']; entries: Array<PaletteItem & { index: number }> }> = []
    const map = new Map<PaletteItem['group'], Array<PaletteItem & { index: number }>>()
    items.forEach((item, index) => {
      const list = map.get(item.group) ?? []
      list.push({ ...item, index })
      if (!map.has(item.group)) {
        map.set(item.group, list)
        groups.push({ label: item.group, entries: list })
      }
    })
    return groups
  }, [items])

  function choose(path: string) {
    onNavigate(path)
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Search and commands" size="lg">
      <div className="relative">
        <Search className="absolute left-3 top-3 size-4 text-muted" />
        <Input
          ref={input}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((value) => Math.min(value + 1, Math.max(0, items.length - 1)))
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((value) => Math.max(value - 1, 0))
            }
            if (e.key === 'Enter' && items[active]) choose(items[active].path)
          }}
          className="h-11 pl-9"
          placeholder="Search files, events, and commands…"
          aria-label="Search workspace"
        />
      </div>
      <div className="mt-3 max-h-80 overflow-auto" role="listbox" aria-label="Search results">
        {result.isLoading ? (
          <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
        ) : items.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">No results for “{debounced}”.</p>
        ) : (
          <div className="space-y-3">
            {grouped.map((section) => (
              <div key={section.label}>
                <p className="px-3 pb-1 text-xs font-medium text-muted">{section.label}</p>
                {section.entries.map((item) => (
                  <InteractiveButton
                    key={`${item.path}-${item.index}`}
                    hoverY={0}
                    hoverScale={1}
                    tapScale={0.99}
                    onMouseMove={() => setActive(item.index)}
                    onClick={() => choose(item.path)}
                    role="option"
                    aria-selected={active === item.index}
                    className={cn('flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors', active === item.index ? 'bg-brand-soft' : 'hover:bg-canvas')}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-panel text-brand shadow-sm">
                      <item.icon className="size-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{item.title}</span>
                      {item.subtitle && <span className="block truncate text-xs text-muted">{item.subtitle}</span>}
                    </span>
                    {active === item.index && <span className="ml-auto text-xs text-muted">Enter ↵</span>}
                  </InteractiveButton>
                ))}
              </div>
            ))}
            {debounced && result.hasNextPage && (
              <div className="pt-1 text-center">
                <Button size="sm" variant="ghost" disabled={result.isFetchingNextPage} onClick={() => void result.fetchNextPage()}>
                  {result.isFetchingNextPage ? 'Loading more…' : 'Load more results'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
      <p className="mt-3 border-t border-line pt-3 text-xs text-muted">Use ↑↓ to navigate · Enter to open · Esc to close</p>
    </Modal>
  )
}
