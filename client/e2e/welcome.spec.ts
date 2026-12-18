import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/auth/me', route => route.fulfill({
    status: 401, json: { error: { code: 'AUTH_REQUIRED', message: 'Authentication is required.' } },
  }))
})

test('public tour and sliding account panels', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Take a tour' }).click()
  await expect(page.getByRole('heading', { name: 'Documents' })).toBeVisible()
  await page.getByRole('button', { name: 'Next tool' }).click()
  await expect(page.getByRole('heading', { name: 'Sticky Notes' })).toBeVisible()
  await page.getByRole('link', { name: 'Open Sticky Notes' }).click()
  await expect(page).toHaveURL(/\/login$/)
  const email = page.getByLabel('Work email')
  const emailCenter = () => email.evaluate(input => input.getBoundingClientRect().left + input.clientWidth / 2)
  await expect.poll(emailCenter).toBeGreaterThan(900)
  await email.fill('alex@example.test')
  await page.getByRole('link', { name: 'Create an account' }).click()
  await expect(page).toHaveURL(/\/register$/)
  await expect.poll(emailCenter).toBeLessThan(540)
  await expect(email).toHaveValue('alex@example.test')
  await expect(page.getByLabel('Invite code')).toBeVisible()
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect.poll(emailCenter).toBeGreaterThan(900)
})

test('small screens retain the introduction and both forms with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Take a tour' })).toBeVisible()
  await expect(page.locator('main img')).toHaveJSProperty('naturalWidth', 1280)
  await expect(page.getByRole('button', { name: 'Pause animation' })).toHaveCount(0)
  const width = () => page.locator('body').evaluate(body => body.scrollWidth)
  expect(await width()).toBe(390)
  await page.getByRole('main').getByRole('link', { name: 'Get started' }).click()
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
  expect(await width()).toBe(390)
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await expect(page.locator('form')).toHaveCSS('animation-name', 'none')
  expect(await width()).toBe(390)
})
