import type { ComponentType, LazyExoticComponent } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { Role } from '../core/types'

export interface AppRoute {
  id: string
  path: string
  loadingLabel: string
  Page: LazyExoticComponent<ComponentType>
}

export interface AppCommand {
  id: string
  label: string
  path: string
  keywords: string[]
}

export interface AppManifest {
  id: string
  label: string
  description: string
  icon: LucideIcon
  path: string
  roles: Role[]
  routes: AppRoute[]
  commands: AppCommand[]
}
