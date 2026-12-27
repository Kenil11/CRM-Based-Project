import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ToolIcon, type ToolId } from '../atoms'

export function PageHeader({ tool, icon, title, description, actions }: {
  tool: ToolId
  icon: LucideIcon
  title: string
  description: string
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-5">
      <div className="flex items-center gap-4">
        <ToolIcon tool={tool} icon={icon} size="lg" />
        <div>
          <h1 className="font-display text-4xl font-bold leading-none">{title}</h1>
          <p className="mt-2 text-sm text-muted">{description}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  )
}
