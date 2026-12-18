import { useId, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { cn } from '../../lib/utils'
import { InteractiveButton } from '../atoms'

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string; icon?: ReactNode }[]
  label: string
  className?: string
}) {
  const groupId = useId()
  return (
    <div className={cn('inline-flex rounded-xl border border-line bg-canvas p-1', className)} role="group" aria-label={label}>
      {options.map((option) => {
        const active = value === option.value
        return (
          <InteractiveButton
            key={option.value}
            hoverScale={1.01}
            tapScale={0.96}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors',
              active ? 'text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {active && (
              <motion.span
                layoutId={`segmented-pill-${groupId}`}
                transition={{ type: 'spring', stiffness: 500, damping: 35, mass: 0.45 }}
                className="absolute inset-0 rounded-lg bg-panel shadow-sm"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {option.icon}
              {option.label}
            </span>
          </InteractiveButton>
        )
      })}
    </div>
  )
}
