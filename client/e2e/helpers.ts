import { expect, type Page } from '@playwright/test'

export const accounts = {
  admin: { email: process.env.E2E_ADMIN_EMAIL ?? 'admin@northstar.test', password: process.env.E2E_ADMIN_PASSWORD ?? 'AdminWorkspace!1' },
  editor: { email: process.env.E2E_EDITOR_EMAIL ?? 'editor@northstar.test', password: process.env.E2E_EDITOR_PASSWORD ?? 'EditorWorkspace!1' },
  viewer: { email: process.env.E2E_VIEWER_EMAIL ?? 'viewer@northstar.test', password: process.env.E2E_VIEWER_PASSWORD ?? 'ViewerWorkspace!1' },
}

export async function signIn(page: Page, role: keyof typeof accounts = 'admin') {
  await page.goto('/login')
  await page.getByLabel('Work email').fill(accounts[role].email)
  await page.getByLabel('Password', { exact: true }).fill(accounts[role].password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening)/ })).toBeVisible()
}

export async function createDocument(page: Page, title = `E2E document ${Date.now()}`) {
  await page.goto('/documents')
  await page.getByRole('button', { name: 'New document' }).click()
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Create document' }).click()
  await expect(page.getByLabel('Document title')).toHaveValue(title)
  return { title, url: page.url() }
}
