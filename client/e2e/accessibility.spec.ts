import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

test('tablet shell remains keyboard navigable and reduced-motion safe', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
  await signIn(page, 'admin')
  await page.setViewportSize({ width: 768, height: 1024 })
  await expect(page.locator('aside[aria-label="Primary navigation"]')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('dialog', { name: 'Search and commands' })).toBeVisible()
  await expect(page.getByLabel('Search workspace')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).not.toHaveCSS('overflow-x', 'scroll')
})
