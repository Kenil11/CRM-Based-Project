import { expect, test } from '@playwright/test'
import { createDocument, signIn } from './helpers'

test.describe('document lifecycle and editor', () => {
  test.beforeEach(async ({ page }) => signIn(page, 'admin'))

  test('creates, edits metadata, formats, comments, versions, exports, stars, trashes, and restores', async ({ page }) => {
    const doc = await createDocument(page)
    const editor = page.locator('.editor-content .tiptap')
    await editor.click()
    await editor.fill('Quarterly plan roadmap')
    await editor.selectText()
    await page.getByRole('button', { name: 'Bold' }).click()
    await expect(editor.locator('strong')).toContainText('Quarterly plan roadmap')

    // Rename inline in header without losing editor content
    const updatedTitle = `${doc.title} v2`
    await page.getByLabel('Document title').fill(updatedTitle)
    await page.getByLabel('Document title').blur()
    await expect(editor.locator('strong')).toContainText('Quarterly plan roadmap')

    // Commenting: create, edit, reply, resolve
    await editor.selectText()
    await page.getByRole('tab', { name: 'Review' }).click()
    await page.getByRole('button', { name: 'Comments' }).first().click()
    await page.getByLabel('New comment').fill('Initial comment')
    await page.getByRole('button', { name: 'Comment', exact: true }).click()
    await expect(page.getByText('Initial comment')).toBeVisible()
    await page.getByRole('button', { name: 'Edit message' }).click()
    await page.locator('aside textarea').first().fill('Updated comment')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Updated comment')).toBeVisible()
    await page.getByRole('button', { name: 'Resolve', exact: true }).click()
    await expect(page.getByText('No open comments')).toBeVisible()

    // Versioning
    await page.getByRole('button', { name: 'Version history' }).click()
    await page.getByPlaceholder('Name this version').fill('Approved draft')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Approved draft')).toBeVisible()

    // Export
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: /Export/ }).click()
    await page.getByRole('menuitem', { name: 'PDF document (.pdf)' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.pdf$/)

    // Library: Star filter, list view action menu, trash & restore
    await page.getByRole('button', { name: 'Back to documents' }).click()
    await page.getByRole('button', { name: `Actions for ${updatedTitle}` }).click()
    await page.getByRole('menuitem', { name: 'Star' }).click()
    await page.getByRole('button', { name: 'Starred' }).click()
    await expect(page.getByText(updatedTitle)).toBeVisible()
    await page.getByRole('button', { name: 'Starred' }).click()

    await page.getByRole('button', { name: `Actions for ${updatedTitle}` }).click()
    await page.getByRole('menuitem', { name: 'Move to trash' }).click()
    await page.getByRole('button', { name: 'Trash' }).click()
    await expect(page.getByText(updatedTitle)).toBeVisible()
    await page.getByRole('button', { name: `Actions for ${updatedTitle}` }).click()
    await page.getByRole('menuitem', { name: 'Restore' }).click()
    await page.getByRole('button', { name: 'All documents' }).click()
    await expect(page.getByText(updatedTitle)).toBeVisible()
  })

  test('inserts a table and a signed image with alt text', async ({ page }) => {
    await page.route('**/api/v1/uploads/sign', (route) => route.fulfill({
      json: { upload: { cloudName: 'demo', apiKey: 'public', timestamp: 1700000000, signature: 'signed', folder: 'test', publicId: 'image-1', resourceType: 'image', maxBytes: 10485760 } },
    }))
    await page.route('https://api.cloudinary.com/**', (route) => route.fulfill({
      json: { secure_url: 'https://res.cloudinary.com/demo/image/upload/image-1.png', public_id: 'image-1', width: 320, height: 200, bytes: 100, format: 'png' },
    }))
    await createDocument(page)
    await page.getByRole('tab', { name: 'Insert' }).click()
    await page.getByRole('button', { name: 'Insert 3 by 3 table' }).click()
    await expect(page.locator('.tiptap table')).toBeVisible()
    await page.getByRole('button', { name: 'Add image' }).click()
    await page.locator('input[type=file]').setInputFiles({ name: 'diagram.png', mimeType: 'image/png', buffer: Buffer.from('image') })
    await page.getByLabel('Alt text').fill('Quarterly workflow diagram')
    await page.getByRole('button', { name: 'Insert image' }).click()
    await expect(page.locator('.tiptap img')).toHaveAttribute('alt', 'Quarterly workflow diagram')
  })
})
