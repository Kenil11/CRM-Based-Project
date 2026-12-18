import { describe, expect, it } from 'vitest'
import { appModules } from './registry'

describe('application manifest registry', () => {
  it('exposes unique app, route, and command identifiers', () => {
    const appIds = appModules.map((app) => app.id)
    const routeIds = appModules.flatMap((app) => app.routes.map((route) => route.id))
    const commandIds = appModules.flatMap((app) => app.commands.map((command) => command.id))

    expect(new Set(appIds).size).toBe(appIds.length)
    expect(new Set(routeIds).size).toBe(routeIds.length)
    expect(new Set(commandIds).size).toBe(commandIds.length)
  })

  it('keeps route and command ownership inside every app manifest', () => {
    for (const app of appModules) {
      expect(app.path.startsWith('/')).toBe(true)
      expect(app.routes.length).toBeGreaterThan(0)
      expect(app.commands.length).toBeGreaterThan(0)
      expect(app.roles).toEqual(expect.arrayContaining(['admin', 'editor', 'viewer']))
    }
  })
})
