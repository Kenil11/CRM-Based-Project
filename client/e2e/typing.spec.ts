import { expect, test, type Page } from '@playwright/test'
import { signIn } from './helpers'

function watchConsole(page: Page) {
  const problems: string[] = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => {
    if (['warning', 'error'].includes(message.type())) problems.push(message.text())
  })
  return problems
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const typingInput = (page: Page) => page.getByLabel('Typing input', { exact: true })

test('AC-01 AC-03 AC-05–09 AC-16 custom preset, keyboard restart, solo results and score views', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
  await signIn(page, 'viewer')
  const problems = watchConsole(page)
  await page.getByRole('link', { name: 'Typing Test' }).click()
  await expect(typingInput(page)).toBeFocused()
  await expect(page.locator('[data-scene="keyboard"]')).toHaveAttribute('data-renderer', '2d')
  await page.keyboard.press('Tab')
  await expect(button(page, 'Restart')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(typingInput(page)).toBeFocused()

  const preset = 'Warmup ' + Date.now()
  await button(page, 'Customize').click()
  await page.getByLabel('Custom text', { exact: true }).fill('cat dog')
  await page.getByLabel('Preset name').fill(preset)
  await button(page, 'Save preset').click()
  await expect(page.getByText('Preset saved', { exact: true })).toBeVisible()
  await page.reload()
  await button(page, 'Customize').click()
  await button(page, preset).click()
  await expect(page.getByLabel('Custom text', { exact: true })).toHaveValue('cat dog')
  await button(page, 'Apply settings').click()
  await expect(typingInput(page)).toBeFocused()
  await page.keyboard.type('cat dog', { delay: 100 })
  await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Typing speed by second' })).toBeVisible()
  await expect(page.getByText('Saved to history')).toBeVisible()
  await button(page, 'View history').click()
  await expect(page.getByRole('region', { name: 'Recent tests' }).getByText('Custom text').first()).toBeVisible()
  await button(page, 'Leaderboard').click()
  await page.getByLabel('Leaderboard mode').selectOption('words')
  await button(page, 'Daily').click()
  await expect(page.getByRole('heading', { name: 'Workspace leaderboard' })).toBeVisible()
  await expect(page.getByText('Custom text', { exact: true })).toHaveCount(0)

  await button(page, 'Solo').click()
  await button(page, 'Customize').click()
  await button(page, 'Delete ' + preset).click()
  await expect(page.getByText('Preset deleted')).toBeVisible()
  expect(problems).toEqual([])
})

test('AC-10–13 AC-15 two independent users race on one target and rematch', async ({ page: host, browser }) => {
  const guestContext = await browser.newContext({ viewport: host.viewportSize() })
  const guest = await guestContext.newPage()
  try {
    await Promise.all([signIn(host, 'admin'), signIn(guest, 'editor')])
    const hostIssues = watchConsole(host)
    const guestIssues = watchConsole(guest)
    await host.goto('/typing')
    await button(host, 'Customize').click()
    await host.getByLabel('Custom text', { exact: true }).fill('cat dog')
    await button(host, 'Apply settings').click()
    await expect(typingInput(host)).toBeFocused()
    await button(host, 'Multiplayer').click()
    await button(host, 'Create room').click()
    await expect(host).toHaveURL(/[?&]room=[A-Z0-9]{6}/)
    await guest.goto(host.url())
    await button(guest, 'Ready').click()
    await button(host, 'Ready').click()
    await button(host, 'Start race').click()
    for (const player of [host, guest]) {
      await expect(typingInput(player)).toBeFocused({ timeout: 10_000 })
      await expect(player.getByRole('progressbar')).toHaveCount(2)
      await expect(player.locator('.typing-word')).toHaveText(['cat', 'dog'])
    }
    await host.keyboard.type('cat dog', { delay: 130 })
    await guest.keyboard.type('cat dog', { delay: 130 })
    await expect(button(host, 'Rematch')).toBeVisible()
    await button(host, 'Rematch').click()
    await expect(button(guest, 'Ready')).toBeVisible()
    await expect(button(host, 'Start race')).toBeDisabled()
    expect([...hostIssues, ...guestIssues]).toEqual([])
  } finally {
    await guestContext.close()
  }
})
