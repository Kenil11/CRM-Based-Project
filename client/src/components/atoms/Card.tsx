import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/utils'

export function Card({
  className,
  interactive = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-line bg-panel',
        interactive && 'transition-[transform,border-color,box-shadow] duration-150 hover:border-brand/40 hover:shadow-float',
        className,
      )}
      {...props}
    />
  )
}

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        'relative block overflow-hidden rounded-lg bg-line/70 after:absolute after:inset-0 after:-translate-x-full after:animate-shimmer after:bg-gradient-to-r after:from-transparent after:via-white/40 after:to-transparent motion-reduce:after:animate-none',
        className,
      )}
      aria-hidden="true"
      {...props}
    />
  )
}
