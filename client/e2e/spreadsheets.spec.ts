import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

test.describe('spreadsheets workspace app', () => {
  test.beforeEach(async ({ page }) => signIn(page, 'admin'))

  test('keeps narrow workbooks as normal-width cells and fills the viewport with grid columns', async ({ page }) => {
    const title = `E2E Narrow Grid ${Date.now()}`
    await page.getByRole('link', { name: 'Spreadsheets' }).click()
    await page.getByRole('button', { name: 'New spreadsheet' }).click()
    await page.getByLabel('Title', { exact: true }).fill(title)
    await page.getByRole('button', { name: 'Create spreadsheet' }).click()
    await expect(page.getByLabel('Spreadsheet title')).toHaveValue(title)

    const sheetId = page.url().match(/\/spreadsheets\/([^/]+)\/edit/)?.[1]
    expect(sheetId).toBeTruthy()
    const apiBase = process.env.E2E_API_URL ?? 'http://localhost:8787/api/v1'
    const csrfResponse = await page.request.get(`${apiBase}/auth/csrf`)
    const { csrfToken } = await csrfResponse.json() as { csrfToken: string }
    const detailResponse = await page.request.get(`${apiBase}/spreadsheets/${sheetId}`)
    const { spreadsheet } = await detailResponse.json() as { spreadsheet: { revision: number } }
    const patchResponse = await page.request.patch(`${apiBase}/spreadsheets/${sheetId}`, {
      headers: { 'X-CSRF-Token': csrfToken },
      data: { revision: spreadsheet.revision, columns: 1 },
    })
    expect(patchResponse.ok()).toBe(true)
    await page.reload()

    await expect(page.getByRole('columnheader', { name: 'A', exact: true })).toBeVisible()
    await expect(page.getByRole('columnheader', { name: 'B', exact: true })).toBeVisible()
    const firstCell = await page.getByRole('gridcell', { name: 'Cell A1', exact: true }).boundingBox()
    expect(firstCell?.width).toBeGreaterThanOrEqual(110)
    expect(firstCell?.width).toBeLessThanOrEqual(114)
  })

  test('navigates, creates, evaluates formulas, formats, exports CSV, stars, trashes, and restores', async ({ page }) => {
    const title = `E2E Budget ${Date.now()}`

    await page.getByRole('link', { name: 'Spreadsheets' }).click()
    await expect(page.getByRole('heading', { name: 'Spreadsheets' })).toBeVisible()
    await expect(page.locator('main > div').first()).toHaveCSS('opacity', '1')

    await page.getByRole('button', { name: 'New spreadsheet' }).click()
    await page.getByLabel('Title', { exact: true }).fill(title)
    await page.getByRole('button', { name: 'Create spreadsheet' }).click()
    await expect(page.getByLabel('Spreadsheet title')).toHaveValue(title)

    await page.getByRole('gridcell', { name: 'Cell A1', exact: true }).click()
    await page.getByLabel('Formula bar').fill('120')
    await page.getByRole('gridcell', { name: 'Cell A2', exact: true }).click()
    await page.getByLabel('Formula bar').fill('80')
    await page.getByRole('gridcell', { name: 'Cell A3', exact: true }).click()
    await page.getByLabel('Formula bar').fill('=SUM(A1:A2)')
    await page.getByRole('button', { name: 'Bold cell' }).click()
    await page.getByLabel('Number format').selectOption('currency')

    await expect(page.getByRole('gridcell', { name: 'Cell A3', exact: true })).toContainText('$200.00')
    await expect(page.getByText('Saved')).toBeVisible()

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export CSV' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.csv$/)

    await page.getByRole('button', { name: 'Back to spreadsheets' }).click()
    await expect(page.getByText(title)).toBeVisible()

    await page.getByRole('button', { name: `Actions for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Star' }).click()
    await page.getByRole('button', { name: 'Starred' }).click()
    await expect(page.getByText(title)).toBeVisible()

    await page.getByRole('button', { name: 'All spreadsheets' }).click()
    await page.getByRole('button', { name: `Actions for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Move to trash' }).click()
    await page.getByRole('button', { name: 'Trash' }).click()
    await expect(page.getByText(title)).toBeVisible()

    await page.getByRole('button', { name: `Actions for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Restore' }).click()
    await page.getByRole('button', { name: 'All spreadsheets' }).click()
    await expect(page.getByText(title)).toBeVisible()
  })
})
