import type { LucideIcon } from 'lucide-react'
import { cn } from '../../lib/utils'

/** Every workspace tool owns one color. `data-tool` sets --tool, --tool-ink and --tool-soft (see styles.css). */
export type ToolId = 'calendar' | 'documents' | 'notes' | 'spreadsheets' | 'whiteboards' | 'typing' | 'home' | 'admin'

export function ToolIcon({ tool, icon: Icon, size = 'md', className }: {
  tool: string
  icon: LucideIcon
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  return (
    <span
      data-tool={tool}
      aria-hidden="true"
      className={cn(
        'tool-icon grid shrink-0 place-items-center',
        size === 'sm' && 'size-7 rounded-lg [&_svg]:size-4',
        size === 'md' && 'size-9 rounded-[.65rem] [&_svg]:size-[18px]',
        size === 'lg' && 'size-14 rounded-2xl [&_svg]:size-7',
        className,
      )}
    >
      <Icon strokeWidth={2.15} />
    </span>
  )
}
