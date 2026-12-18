import { expect, test } from '@playwright/test'
import { createDocument, signIn } from './helpers'

test('two authorized users converge and show presence', async ({ browser }) => {
  const adminContext = await browser.newContext(); const editorContext = await browser.newContext()
  const admin = await adminContext.newPage(); const teammate = await editorContext.newPage()
  await signIn(admin, 'admin'); const document = await createDocument(admin, `Collaboration ${Date.now()}`)
  await admin.getByRole('button', { name: 'Share' }).click()
  await admin.getByRole('dialog').getByRole('combobox').first().selectOption('editor')
  await admin.getByPlaceholder('Search by name or email').fill('editor@northstar.test')
  await admin.getByText('editor@northstar.test').click()
  await expect(admin.getByText('Sharing updated')).toBeVisible()
  await admin.getByRole('button', { name: 'Close dialog' }).click()
  await signIn(teammate, 'editor'); await teammate.goto(document.url)
  await expect(teammate.getByLabel('Document title')).toHaveValue(document.title)
  await expect(teammate.getByText('Editing')).toBeVisible()
  await admin.locator('.tiptap').click(); await admin.locator('.tiptap').fill('Shared content from admin')
  await expect(teammate.locator('.tiptap')).toContainText('Shared content from admin', { timeout: 10_000 })
  await expect(admin.getByText(/online/).last()).toBeVisible()
  await adminContext.close(); await editorContext.close()
})

test('shared viewer opens the document read-only', async ({ browser }) => {
  const adminContext = await browser.newContext(); const viewerContext = await browser.newContext(); const admin = await adminContext.newPage(); const viewer = await viewerContext.newPage()
  await signIn(admin, 'admin'); const document = await createDocument(admin, `Viewer access ${Date.now()}`)
  await admin.getByRole('button', { name: 'Share' }).click(); await admin.getByPlaceholder('Search by name or email').fill('viewer@northstar.test'); await admin.getByText('viewer@northstar.test').click()
  await signIn(viewer, 'viewer'); await viewer.goto(document.url)
  await expect(viewer.getByText('View only')).toBeVisible(); await expect(viewer.locator('.tiptap')).toHaveAttribute('contenteditable', 'false')
  await adminContext.close(); await viewerContext.close()
})
