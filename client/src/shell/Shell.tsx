import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { Bell, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, Compass, Grid3X3, Home, LogOut, MailOpen, Moon, Search, Settings, Sun } from 'lucide-react'
import { api } from '../core/api'
import { useAuth } from '../core/auth'
import { keys, queryClient } from '../core/query'
import { useTheme } from '../core/theme'
import { useToast } from '../core/toast'
import type { Notification, PageInfo } from '../core/types'
import { appModules } from '../apps/registry'
import { Avatar, Badge, Button, IconButton, InteractiveButton, LoadingState, Modal } from '../components/ui'
import { useDismissibleLayer } from '../hooks/useDismissibleLayer'
import { cn, relativeTime } from '../lib/utils'
import { CommandPalette } from './command-palette'

export default function Shell() {
  const { user, logout } = useAuth()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('northstar-sidebar') === 'collapsed')
  const [launcher, setLauncher] = useState(false)
  const [notifications, setNotifications] = useState(false)
  const [profile, setProfile] = useState(false)
  const [command, setCommand] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    setLauncher(false)
    setNotifications(false)
    setProfile(false)
  }, [location.pathname, location.search])

  const openCommandPalette = () => {
    setLauncher(false)
    setNotifications(false)
    setProfile(false)
    setCommand(true)
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setLauncher(false)
        setNotifications(false)
        setProfile(false)
        setCommand(true)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const width = collapsed ? 'w-[4.5rem]' : 'w-60'
  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-brand focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-brand-contrast"
      >
        Skip to main content
      </a>
      <aside className={cn('relative z-30 flex shrink-0 flex-col border-r border-line bg-panel transition-[width] duration-200 no-print', width)} aria-label="Primary navigation">
        <div className={cn('flex h-16 items-center border-b border-line px-4', collapsed ? 'justify-center' : 'justify-between')}>
          <Link to="/" className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand text-brand-contrast"><Compass className="size-5" /></span>
            {!collapsed && <span className="truncate font-semibold tracking-tight">Northstar</span>}
          </Link>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Workspace modules">
          <SideLink to="/" icon={Home} label="Home" collapsed={collapsed} end />
          <p className={cn('px-3 pb-1 pt-5 text-[10px] font-bold uppercase tracking-[.16em] text-muted', collapsed && 'sr-only')}>Workspace</p>
          {appModules.filter((app) => user && app.roles.includes(user.role)).map((app) => (
            <SideLink key={app.id} to={app.path} icon={app.icon} label={app.label} collapsed={collapsed} />
          ))}
        </nav>
        {user?.role === 'admin' && (
          <div className="border-t border-line p-3">
            <SideLink to="/admin/users" icon={Settings} label="Administration" collapsed={collapsed} />
          </div>
        )}
        <InteractiveButton
          onClick={() => {
            const next = !collapsed
            setCollapsed(next)
            localStorage.setItem('northstar-sidebar', next ? 'collapsed' : 'open')
          }}
          hoverScale={1.08}
          tapScale={0.92}
          className="absolute -right-3 top-20 grid size-6 place-items-center rounded-full border border-line bg-panel text-muted shadow-sm hover:text-ink"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="size-3.5" /> : <ChevronLeft className="size-3.5" />}
        </InteractiveButton>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative z-20 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-panel/95 px-5 backdrop-blur no-print">
          <IconButton label="Open app launcher" onClick={() => setLauncher(true)}>
            <Grid3X3 className="size-5" />
          </IconButton>
          <InteractiveButton
            onClick={openCommandPalette}
            hoverY={-0.5}
            hoverScale={1.004}
            tapScale={0.99}
            className="mx-auto flex h-10 w-full max-w-xl items-center gap-3 rounded-xl border border-line bg-canvas px-3.5 text-sm text-muted transition-colors hover:border-brand/40 hover:bg-panel"
            aria-label="Open search and commands"
          >
            <Search className="size-4" />
            <span className="truncate">Search workspace</span>
            <kbd className="ml-auto rounded-md border border-line bg-panel px-1.5 py-0.5 text-[10px]">⌘ K</kbd>
          </InteractiveButton>
          <NotificationButton open={notifications} onOpenChange={(next) => { setNotifications(next); if (next) setProfile(false) }} />
          <ProfileMenuButton
            open={profile}
            onOpenChange={(next) => { setProfile(next); if (next) setNotifications(false) }}
            onLogout={logout}
          />
        </header>
        <main className="min-h-0 flex-1 overflow-auto" id="main-content" tabIndex={-1}>
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="min-h-full"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
      <AppLauncher open={launcher} onClose={() => setLauncher(false)} />
      <CommandPalette open={command} onClose={() => setCommand(false)} onNavigate={navigate} />
    </div>
  )
}

function SideLink({ to, icon: Icon, label, collapsed, end }: { to: string; icon: typeof Home; label: string; collapsed: boolean; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? label : undefined}
      className={({ isActive }) => cn(
        'flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
        isActive && 'bg-brand-soft text-brand',
        collapsed && 'justify-center px-0',
      )}
    >
      <Icon className="size-[18px] shrink-0" />
      <span className={cn('truncate', collapsed && 'sr-only')}>{label}</span>
    </NavLink>
  )
}

function NotificationButton({ open, onOpenChange }: { open: boolean; onOpenChange: (next: boolean) => void }) {
  const toast = useToast()
  const ref = useDismissibleLayer(open, () => onOpenChange(false))
  const result = useQuery({
    queryKey: keys.notifications,
    queryFn: () => api<{ items: Notification[]; pageInfo: PageInfo; unreadCount: number }>('/notifications?limit=20'),
    refetchInterval: 60_000,
  })
  const markOne = useMutation({
    mutationFn: ({ id, read }: { id: string; read: boolean }) => api<{ notification: Notification; unreadCount: number }>(`/notifications/${id}`, { method: 'PATCH', body: { read } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.notifications }),
    onError: (error: Error) => toast.push({ title: 'Could not update notification', description: error.message, tone: 'error' }),
  })
  const readAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST', body: {} }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.notifications }),
    onError: (error: Error) => toast.push({ title: 'Could not clear notifications', description: error.message, tone: 'error' }),
  })

  return (
    <div ref={ref} className="relative">
      <IconButton label="Notifications" onClick={() => onOpenChange(!open)} aria-expanded={open} aria-haspopup="dialog">
        <Bell className="size-5" />
        {Boolean(result.data?.unreadCount) && (
          <span className="absolute right-1 top-1 min-w-4 rounded-full bg-danger px-1 text-[9px] leading-4 text-white">
            {Math.min(result.data!.unreadCount, 99)}
          </span>
        )}
      </IconButton>
      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 top-12 w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-panel shadow-panel">
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <p className="font-semibold">Notifications</p>
              <p className="text-xs text-muted">Updates from your workspace</p>
            </div>
            <Button size="sm" variant="ghost" disabled={!result.data?.unreadCount || readAll.isPending} onClick={() => readAll.mutate()}>
              <CheckCheck className="size-3.5" />
              Mark all read
            </Button>
          </header>
          <div className="max-h-[26rem] overflow-auto">
            {result.isLoading ? (
              <LoadingState />
            ) : !result.data?.items.length ? (
              <p className="p-8 text-center text-sm text-muted">You’re all caught up.</p>
            ) : (
              result.data.items.map((item) => {
                const targetPath = item.resource.type === 'document'
                  ? `/documents/${item.resource.id}/edit${item.commentThreadId ? `?thread=${item.commentThreadId}` : ''}`
                  : item.resource.type === 'whiteboard'
                    ? `/whiteboards/${item.resource.id}/edit`
                    : item.resource.type === 'spreadsheet'
                      ? `/spreadsheets/${item.resource.id}/edit`
                      : `/notes?open=${item.resource.id}`
                return (
                  <div key={item.id} className={cn('flex items-start gap-3 border-b border-line/70 p-3.5 hover:bg-canvas', !item.readAt && 'bg-brand-soft/50')}>
                    <Link
                      to={targetPath}
                      onClick={() => {
                        if (!item.readAt) markOne.mutate({ id: item.id, read: true })
                        onOpenChange(false)
                      }}
                      className="flex min-w-0 flex-1 gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      <Avatar name={item.actor?.displayName ?? 'Team member'} src={item.actor?.avatarUrl} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">
                          <strong>{item.actor?.displayName ?? 'Team member'}</strong>{' '}
                          {item.type === 'mention' ? 'mentioned you' : 'shared something with you'}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {item.resource.title ?? (item.resource.type === 'document' ? 'Document' : item.resource.type === 'whiteboard' ? 'Whiteboard' : item.resource.type === 'spreadsheet' ? 'Spreadsheet' : 'Sticky note')} · {relativeTime(item.createdAt)}
                        </p>
                      </div>
                    </Link>
                    <IconButton
                      label={item.readAt ? 'Mark as unread' : 'Mark as read'}
                      onClick={() => markOne.mutate({ id: item.id, read: !item.readAt })}
                      className="size-7 shrink-0"
                    >
                      {item.readAt ? <MailOpen className="size-3.5" /> : <Check className="size-3.5 text-brand" />}
                    </IconButton>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function ProfileMenuButton({ open, onOpenChange, onLogout }: { open: boolean; onOpenChange: (next: boolean) => void; onLogout: () => Promise<void> }) {
  const { user } = useAuth()
  const { theme, setTheme } = useTheme()
  const ref = useDismissibleLayer(open, () => onOpenChange(false))

  return (
    <div ref={ref} className="relative">
      <InteractiveButton
        onClick={() => onOpenChange(!open)}
        className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-canvas"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="User menu"
      >
        <Avatar name={user?.displayName ?? ''} src={user?.avatarUrl} />
        <ChevronDown className="size-3.5 text-muted" />
      </InteractiveButton>
      {open && (
        <motion.div
          role="dialog"
          aria-label="User account"
          initial={{ opacity: 0, scale: 0.96, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 520, damping: 32, mass: 0.45 }}
          className="origin-top-right absolute right-0 top-12 w-64 rounded-2xl border border-line bg-panel p-2 shadow-panel"
        >
          <div className="border-b border-line p-3">
            <p className="truncate text-sm font-semibold">{user?.displayName}</p>
            <p className="truncate text-xs text-muted">{user?.email}</p>
            <Badge className="mt-2 capitalize" tone="brand">{user?.role}</Badge>
          </div>
          <div className="p-1.5">
            <p className="px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-muted">Appearance</p>
            <div className="grid grid-cols-3 gap-1">
              {(['light', 'dark', 'system'] as const).map((value) => (
                <InteractiveButton
                  key={value}
                  onClick={() => setTheme(value)}
                  aria-pressed={theme === value}
                  className={cn('flex flex-col items-center gap-1 rounded-lg p-2 text-[10px] capitalize text-muted hover:bg-canvas', theme === value && 'bg-brand-soft text-brand')}
                >
                  {value === 'light' ? <Sun className="size-4" /> : value === 'dark' ? <Moon className="size-4" /> : <Settings className="size-4" />}
                  {value}
                </InteractiveButton>
              ))}
            </div>
          </div>
          <InteractiveButton
            hoverScale={1}
            tapScale={0.98}
            onClick={() => { onOpenChange(false); void onLogout() }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-canvas hover:text-ink"
          >
            <LogOut className="size-4" />
            Sign out
          </InteractiveButton>
        </motion.div>
      )}
    </div>
  )
}

function AppLauncher({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth()
  const visibleApps = appModules.filter((app) => !user || app.roles.includes(user.role))
  return (
    <Modal open={open} onClose={onClose} title="Apps" description="Open a Northstar workspace app." size="sm">
      <div className="grid grid-cols-2 gap-3">
        {visibleApps.map((app) => (
          <Link
            key={app.id}
            to={app.path}
            onClick={onClose}
            className="group rounded-xl border border-line p-4 text-center hover:border-brand/30 hover:bg-brand-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <span className="mx-auto grid size-11 place-items-center rounded-xl bg-brand-soft text-brand transition-transform group-hover:scale-105">
              <app.icon className="size-5" />
            </span>
            <p className="mt-2 text-sm font-semibold">{app.label}</p>
          </Link>
        ))}
      </div>
    </Modal>
  )
}
