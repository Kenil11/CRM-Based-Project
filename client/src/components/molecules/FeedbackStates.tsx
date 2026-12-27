import type { ReactNode } from 'react'
import { AlertTriangle, Inbox, LoaderCircle, type LucideIcon } from 'lucide-react'
import { Button } from '../atoms'

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted" role="status">
      <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" />
      {label}
      <span className="sr-only">…</span>
    </div>
  )
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: LucideIcon
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-14 text-center">
      <span className="mb-4 rounded-2xl bg-brand-soft p-3 text-brand">
        <Icon className="size-6" />
      </span>
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      <p className="mt-1 text-sm leading-6 text-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function ErrorState({
  title = 'Something went wrong',
  description,
  retry,
}: {
  title?: string
  description?: string
  retry?: () => void
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-14 text-center" role="alert">
      <span className="mb-4 rounded-2xl bg-red-500/10 p-3 text-danger">
        <AlertTriangle className="size-6" />
      </span>
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      <p className="mt-1 text-sm leading-6 text-muted">{description ?? 'We could not load this content. Try again.'}</p>
      {retry && <Button className="mt-5" variant="secondary" onClick={retry}>Try again</Button>}
    </div>
  )
}
