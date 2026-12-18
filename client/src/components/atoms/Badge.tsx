import type { PropsWithChildren } from 'react'
import { cn } from '../../lib/utils'

export function Badge({
  children,
  tone = 'neutral',
  className,
}: PropsWithChildren<{ tone?: 'neutral' | 'brand' | 'success' | 'warning'; className?: string }>) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
        tone === 'brand' && 'bg-brand-soft text-brand',
        tone === 'success' && 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
        tone === 'warning' && 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
        tone === 'neutral' && 'bg-canvas text-muted',
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Avatar({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-xs font-bold text-brand ring-2 ring-panel',
        className,
      )}
      title={name}
      aria-label={name}
    >
      {src ? (
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
      )}
    </span>
  )
}
