import { expect, test, type Page } from '@playwright/test'
import { createDocument, signIn } from './helpers'

const form = (page: Page) => page.getByRole('dialog', { name: /(New|Edit) event/ })
const block = (page: Page, title: string) => page.locator('.cal-event', { hasText: title })

async function openDay(page: Page, day: string) {
  await page.addInitScript(() => localStorage.setItem('northstar-calendar-view', 'day'))
  await page.goto(`/calendar?date=${day}`)
  await expect(page.getByRole('region', { name: 'Hours' })).toBeVisible()
}

test.describe('calendar', () => {
  // Each project gets its own empty day, so parallel runs do not overlap.
  const dayFor = (project: string, day: number) => `2031-0${project === 'chromium' ? 3 : 4}-${String(day).padStart(2, '0')}`

  test('adds, moves, resizes, finishes, deletes and restores an event', async ({ page }, info) => {
    const day = dayFor(info.project.name, 3)
    const title = `Focus ${Date.now()}`
    await signIn(page, 'editor')
    await openDay(page, day)
    await page.getByRole('button', { name: 'New event' }).click()
    await form(page).getByRole('button', { name: 'Add event' }).click()
    await expect(form(page).getByRole('alert')).toHaveText('Add a title.')
    await form(page).getByLabel('Event title').fill(title)
    await form(page).getByLabel('Start time').fill('10:00')
    await expect(form(page).getByLabel('End time')).toHaveValue('11:00')
    await form(page).getByRole('button', { name: 'Add event' }).click()
    await expect(form(page)).toBeHidden()

    const event = block(page, title)
    await event.scrollIntoViewIfNeeded()
    const hour = (await event.boundingBox())!.height
    const drag = async (fromY: number, by: number) => {
      const box = (await event.boundingBox())!
      await page.mouse.move(box.x + 40, box.y + (fromY < 0 ? box.height + fromY : fromY))
      await page.mouse.down()
      await page.mouse.move(box.x + 40, box.y + (fromY < 0 ? box.height + fromY : fromY) + by, { steps: 6 })
      const saved = page.waitForResponse((response) => response.request().method() === 'PATCH' && response.url().includes('/calendar/events/'))
      await page.mouse.up()
      expect((await saved).status()).toBe(200)
    }
    await drag(12, hour)
    await drag(-3, hour / 2)
    await event.click()
    await expect(form(page).getByLabel('Start time')).toHaveValue('11:00')
    await expect(form(page).getByLabel('End time')).toHaveValue('12:30')
    await form(page).getByRole('button', { name: 'Mark done' }).click()
    await expect(event).toHaveAttribute('data-done', 'true')

    await event.click()
    await form(page).getByRole('button', { name: 'Delete' }).click()
    await expect(event).toHaveCount(0)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(event).toBeVisible()
    await page.reload()
    await expect(event).toHaveAttribute('data-done', 'true')
  })

  test('draws an event on the hours and removes one day of a repeat', async ({ page }, info) => {
    const day = dayFor(info.project.name, 10)
    const title = `Stretch ${Date.now()}`
    await signIn(page, 'editor')
    await openDay(page, day)
    const column = page.locator(`.relative[data-day="${day}"]`)
    const box = (await column.boundingBox())!
    const view = (await page.getByRole('region', { name: 'Hours' }).boundingBox())!
    const hour = box.height / 24
    const start = box.y + Math.ceil((view.y - box.y) / hour + 1) * hour
    await page.mouse.move(box.x + 60, start + 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 60, start + hour * 2, { steps: 6 })
    await page.mouse.up()
    const [from, to] = [await form(page).getByLabel('Start time').inputValue(), await form(page).getByLabel('End time').inputValue()]
    expect(Number(to.slice(0, 2)) - Number(from.slice(0, 2))).toBe(2)
    await form(page).getByLabel('Event title').fill(title)
    await form(page).getByRole('combobox', { name: 'Repeat' }).selectOption('daily')
    await form(page).getByLabel('Repeat until').fill(day.slice(0, 8) + '12')
    await form(page).getByRole('button', { name: 'Add event' }).click()
    await expect(form(page)).toBeHidden()

    await page.getByRole('button', { name: 'Month', exact: true }).click()
    const chips = page.locator('.cal-chip', { hasText: title })
    await expect(chips).toHaveCount(3)
    await chips.nth(1).click()
    await form(page).getByRole('button', { name: 'Remove this day' }).click()
    await expect(chips).toHaveCount(2)
  })

  test('connects files, invitations, search and home', async ({ page, browser }) => {
    const title = `Launch plan ${Date.now()}`
    await signIn(page, 'editor')
    await createDocument(page, title)
    await page.getByRole('button', { name: 'Plan time for this' }).click()
    await expect(form(page).getByLabel('Event title')).toHaveValue(title)
    await expect(form(page).getByRole('link', { name: `Open ${title}` })).toBeVisible()
    await form(page).getByLabel('Start time').fill('23:00')
    await form(page).getByLabel('Invite people').fill('viewer')
    await form(page).getByRole('button', { name: /Viewer/ }).click()
    await form(page).getByRole('button', { name: 'Add event' }).click()
    await expect(form(page)).toBeHidden()

    await page.goto('/')
    const today = page.getByRole('region', { name: 'Today' })
    await today.getByRole('checkbox', { name: `${title} done` }).click()
    await expect(today.getByRole('checkbox', { name: `${title} done` })).toBeChecked()

    await page.keyboard.press('ControlOrMeta+K')
    await page.getByLabel('Search workspace').fill(title)
    await page.getByRole('dialog', { name: 'Search and commands' }).getByRole('option', { name: new RegExp(`${title}.*20\\d\\d`) }).click()
    await expect(form(page).getByLabel('Event title')).toHaveValue(title)

    const context = await browser.newContext()
    const guest = await context.newPage()
    await signIn(guest, 'viewer')
    await guest.getByRole('button', { name: 'Notifications' }).click()
    await guest.getByRole('dialog', { name: 'Notifications' }).getByRole('link', { name: new RegExp(title) }).click()
    const details = guest.getByRole('dialog', { name: title })
    await expect(details).toBeVisible()
    // The document itself was not shared, so the invitation does not reveal it.
    await expect(details.getByRole('link')).toHaveCount(0)
    await expect(guest.getByRole('button', { name: 'New event' })).toHaveCount(0)
    await details.getByRole('button', { name: 'Remove from my calendar' }).click()
    await expect(details).toBeHidden()
    await context.close()
  })

  test('adds a typed task from the daily planner', async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium', 'The planner column needs a wide window.')
    const title = `Call Maya ${Date.now()}`
    await signIn(page, 'editor')
    await openDay(page, '2031-03-20')
    await page.getByLabel('Add a task to this day').fill(`3pm ${title}`)
    await page.getByRole('button', { name: 'Add task' }).click()
    await block(page, title).click()
    await expect(form(page).getByLabel('Start time')).toHaveValue('15:00')
  })
})
