import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

test.describe('authentication, roles, and shell', () => {
  test('signs in, navigates across navbar with single click, switches theme, searches, and signs out', async ({ page }) => {
    await signIn(page, 'admin')

    await page.getByRole('link', { name: 'Documents' }).click()
    await expect(page.getByRole('heading', { name: 'Documents' })).toBeVisible()
    await expect(page.locator('main > div').first()).toHaveCSS('opacity', '1')

    await page.getByRole('link', { name: 'Sticky Notes' }).click()
    await expect(page.getByRole('heading', { name: 'Sticky Notes' })).toBeVisible()
    await expect(page.locator('main > div').first()).toHaveCSS('opacity', '1')

    await page.getByRole('link', { name: 'Home' }).click()
    await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening)/ })).toBeVisible()
    await expect(page.locator('main > div').first()).toHaveCSS('opacity', '1')

    await page.getByRole('button', { name: 'User menu' }).click()
    await page.getByRole('button', { name: 'dark' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)

    await page.keyboard.press('ControlOrMeta+K')
    await expect(page.getByRole('dialog', { name: 'Search and commands' })).toBeVisible()
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'User menu' }).click()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login/)
  })

  test('viewer cannot see create or administration actions', async ({ page }) => {
    await signIn(page, 'viewer')
    await expect(page.getByRole('button', { name: 'New document' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0)
    await page.goto('/admin/users')
    await expect(page).toHaveURL(/\/$/)
  })

  test('rate-limited login keeps the error generic', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Work email').fill('nobody@northstar.test')
    await page.getByLabel('Password', { exact: true }).fill('WrongPassword!1')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toContainText(/incorrect|credentials|sign in|attempts/i)
  })
})
