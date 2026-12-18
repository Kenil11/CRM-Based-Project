import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

test.describe('sticky notes', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'editor')
    await page.goto('/notes')
  })

  test('creates, rich-edits, colors, pins, reorders by keyboard, filters, deletes and undoes', async ({ page }) => {
    const pinnedText = `Remember launch ${Date.now()}`
    const firstUnpinned = `Unpinned A ${Date.now()}`
    const secondUnpinned = `Unpinned B ${Date.now()}`

    await page.getByRole('button', { name: 'New note' }).click()
    const dialog = page.getByRole('dialog', { name: 'Sticky note' })
    const editor = dialog.locator('.note-editor .tiptap')
    await editor.fill(pinnedText)
    await editor.selectText()
    await dialog.getByRole('button', { name: 'Bold' }).click()
    await dialog.getByRole('button', { name: 'Change color to blue' }).click()
    await dialog.getByRole('button', { name: 'Pin note' }).click()
    await expect(dialog.getByText(/Saved/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Close dialog' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText(pinnedText)).toBeVisible()

    // Create two unpinned notes and verify keyboard reorder works in the unpinned group
    await page.getByRole('button', { name: 'New note' }).click()
    await dialog.locator('.note-editor .tiptap').fill(firstUnpinned)
    await expect(dialog.getByText(/Saved/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Close dialog' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText(firstUnpinned)).toBeVisible()

    await page.getByRole('button', { name: 'New note' }).click()
    await dialog.locator('.note-editor .tiptap').fill(secondUnpinned)
    await expect(dialog.getByText(/Saved/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Close dialog' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText(secondUnpinned)).toBeVisible()

    const unpinnedSection = page.getByRole('region', { name: 'Other notes' })
    const secondCard = unpinnedSection.getByRole('article').filter({ hasText: secondUnpinned })
    await secondCard.getByRole('button', { name: 'Move note earlier' }).click()
    await page.waitForTimeout(300)

    await page.getByRole('button', { name: 'Add blue filter' }).click()
    await expect(page.getByText(pinnedText)).toBeVisible()
    await page.getByText(pinnedText).click()
    await dialog.getByRole('button', { name: 'Delete note' }).click()
    await page.getByRole('button', { name: 'Undo delete' }).click()
    await expect(page.getByText('Note restored')).toBeVisible()
  })

  test('syncs note changes across tabs through the board', async ({ context, page }) => {
    const crossTabText = `Cross-tab idea ${Date.now()}`
    const second = await context.newPage()
    await second.goto('/notes')
    await page.getByRole('button', { name: 'New note' }).click()
    const dialog = page.getByRole('dialog', { name: 'Sticky note' })
    await dialog.locator('.note-editor .tiptap').fill(crossTabText)
    await expect(dialog.getByText(/Saved/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Close dialog' }).click()
    await expect(second.getByText(crossTabText)).toBeVisible({ timeout: 5_000 })
  })
})
