import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { LoaderCircle, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/utils'

const buttonSpring = { type: 'spring' as const, stiffness: 520, damping: 32, mass: 0.45 }

type NativeButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart'
>

export interface ButtonProps extends NativeButtonProps {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'xs' | 'sm' | 'md' | 'icon' | 'icon-sm'
  loading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', loading = false, disabled, type = 'button', children, ...props },
  ref,
) {
  const isDisabled = Boolean(disabled || loading)
  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      whileHover={isDisabled ? undefined : { y: -1, scale: 1.015 }}
      whileTap={isDisabled ? undefined : { scale: 0.96, y: 0.5 }}
      transition={buttonSpring}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:pointer-events-none disabled:opacity-50',
        variant === 'primary' && 'bg-brand text-brand-contrast shadow-sm hover:brightness-95',
        variant === 'secondary' && 'border border-line bg-panel text-ink hover:bg-canvas',
        variant === 'ghost' && 'text-muted hover:bg-brand-soft hover:text-ink',
        variant === 'danger' && 'bg-danger text-white shadow-sm hover:brightness-95',
        size === 'xs' && 'h-7 px-2.5 text-xs',
        size === 'sm' && 'h-8 px-3 text-xs',
        size === 'md' && 'h-10 px-4 text-sm',
        size === 'icon' && 'size-9 p-0',
        size === 'icon-sm' && 'size-7 p-0',
        className,
      )}
      {...props}
    >
      {loading && <LoaderCircle className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />}
      {children}
    </motion.button>
  )
})

export interface IconButtonProps extends ButtonProps {
  label: string
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = 'ghost', size = 'icon', ...props },
  ref,
) {
  return <Button ref={ref} size={size} variant={variant} aria-label={label} title={label} {...props} />
})

export interface InteractiveButtonProps extends NativeButtonProps {
  hoverY?: number
  hoverScale?: number
  tapScale?: number
}

/**
 * Shared animated button primitive for custom option cards, list rows, tabs, and swatches.
 */
export const InteractiveButton = forwardRef<HTMLButtonElement, InteractiveButtonProps>(function InteractiveButton(
  { className, disabled, type = 'button', hoverY = 0, hoverScale = 1.01, tapScale = 0.97, ...props },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: hoverY, scale: hoverScale }}
      whileTap={disabled ? undefined : { scale: tapScale }}
      transition={buttonSpring}
      className={cn(
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:pointer-events-none disabled:opacity-45',
        className,
      )}
      {...props}
    />
  )
})

export function MenuItemButton({
  icon: Icon,
  danger,
  className,
  children,
  ...props
}: NativeButtonProps & { icon?: LucideIcon; danger?: boolean; children: ReactNode }) {
  return (
    <motion.button
      type="button"
      role="menuitem"
      whileHover={{ x: 2 }}
      whileTap={{ scale: 0.98 }}
      transition={buttonSpring}
      className={cn(
        'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted transition-colors hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
        danger && 'text-danger hover:bg-red-500/10 hover:text-danger',
        className,
      )}
      {...props}
    >
      {Icon && <Icon className="size-4 shrink-0" />}
      {children}
    </motion.button>
  )
}
