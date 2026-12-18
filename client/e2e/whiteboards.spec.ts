import { expect, test } from '@playwright/test'
import { accounts, signIn } from './helpers'

test.describe('multi-page ink whiteboards', () => {
  test('creates, inks strokes, adds pages, types text, collaborates live, enforces viewer access, and exports PDF', async ({ browser }) => {
    const adminContext = await browser.newContext()
    const editorContext = await browser.newContext()
    const viewerContext = await browser.newContext()
    const admin = await adminContext.newPage()
    const editor = await editorContext.newPage()
    const viewer = await viewerContext.newPage()

    await signIn(admin, 'admin')
    const title = `E2E Board ${Date.now()}`

    await admin.getByRole('link', { name: 'Whiteboards' }).click()
    await expect(admin.getByRole('heading', { name: 'Whiteboards' })).toBeVisible()
    await expect(admin.locator('main > div').first()).toHaveCSS('opacity', '1')

    await admin.getByRole('button', { name: 'New whiteboard' }).click()
    await admin.getByLabel('Title', { exact: true }).fill(title)
    await admin.getByRole('button', { name: 'Square grid' }).click()
    await admin.getByRole('button', { name: 'Create whiteboard' }).click()
    await expect(admin.getByLabel('Whiteboard title')).toHaveValue(title)
    await expect(admin.getByText('Saved')).toBeVisible()

    // Draw freehand stroke on Page 1
    const canvas = admin.getByLabel('Ink writing surface page 1')
    const box = await canvas.boundingBox()
    expect(box).toBeTruthy()
    await admin.mouse.move(box!.x + 120, box!.y + 180)
    await admin.mouse.down()
    await admin.mouse.move(box!.x + 280, box!.y + 240, { steps: 6 })
    await admin.mouse.up()
    await expect(admin.getByText('· 1 stroke')).toBeVisible()

    // Add a second Nebo-style page
    await admin.getByRole('button', { name: 'Add page', exact: true }).click()
    await expect(admin.getByText('Page 2 / 2')).toBeVisible()

    // Write Tiptap text note on Page 2
    await admin.getByRole('button', { name: 'Type rich text note' }).click()
    const page2Text = admin.getByLabel('Page 2 typed notes')
    await page2Text.click()
    await page2Text.fill('Tablet ink meeting summary')

    // Share with editor (read/write) and viewer (read-only)
    await admin.getByRole('button', { name: 'Share' }).click()
    await admin.getByRole('dialog').getByRole('combobox').first().selectOption('editor')
    await admin.getByPlaceholder('Search by name or email').fill(accounts.editor.email)
    await admin.getByText(accounts.editor.email).click()
    await expect(admin.getByText('Sharing updated')).toBeVisible()

    await admin.getByRole('dialog').getByRole('combobox').first().selectOption('viewer')
    await admin.getByPlaceholder('Search by name or email').fill(accounts.viewer.email)
    await admin.getByText(accounts.viewer.email).click()
    await expect(admin.getByText('Sharing updated')).toBeVisible()
    await admin.getByRole('button', { name: 'Close dialog' }).click()

    const boardUrl = admin.url()

    // Editor opens board and sees live ink stroke, Page 2, and typed text via Hocuspocus
    await signIn(editor, 'editor')
    await editor.goto(boardUrl)
    await expect(editor.getByLabel('Whiteboard title')).toHaveValue(title)
    await expect(editor.getByText('Editing')).toBeVisible()
    await expect(editor.getByText('· 1 stroke')).toBeVisible({ timeout: 10_000 })
    await expect(editor.getByText('Page 2 / 2')).toBeVisible({ timeout: 10_000 })
    await expect(editor.getByText('Tablet ink meeting summary')).toBeVisible({ timeout: 10_000 })

    // Viewer opens board in View only mode (cannot add page or draw)
    await signIn(viewer, 'viewer')
    await viewer.goto(boardUrl)
    await expect(viewer.getByText('View only')).toBeVisible()
    await expect(viewer.getByRole('button', { name: 'Add page', exact: true })).toHaveCount(0)

    // Vector multi-page PDF export
    const downloadPromise = admin.waitForEvent('download')
    await admin.getByRole('button', { name: /Export/ }).click()
    await admin.getByRole('menuitem', { name: 'Vector PDF (.pdf)' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.pdf$/)

    // Library star, trash, and restore
    await admin.getByRole('button', { name: 'Back to whiteboards' }).click()
    await admin.getByRole('button', { name: `Actions for ${title}` }).click()
    await admin.getByRole('menuitem', { name: 'Star' }).click()
    await admin.getByRole('button', { name: 'Starred' }).click()
    await expect(admin.getByText(title)).toBeVisible()
    await admin.getByRole('button', { name: 'All whiteboards' }).click()
    await admin.getByRole('button', { name: `Actions for ${title}` }).click()
    await admin.getByRole('menuitem', { name: 'Move to trash' }).click()
    await admin.getByRole('button', { name: 'Trash' }).click()
    await expect(admin.getByText(title)).toBeVisible()
    await admin.getByRole('button', { name: `Actions for ${title}` }).click()
    await admin.getByRole('menuitem', { name: 'Restore' }).click()
    await admin.getByRole('button', { name: 'All whiteboards' }).click()
    await expect(admin.getByText(title)).toBeVisible()

    await adminContext.close()
    await editorContext.close()
    await viewerContext.close()
  })
})
