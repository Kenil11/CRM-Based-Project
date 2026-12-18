import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { TypingSurface } from './TypingSurface'
import { defaultSettings } from './types'

afterEach(() => vi.useRealTimers())

it('AC-03 autofocuses the input, exposes refocus and lets Tab then Enter restart without trapping focus', async () => {
  // Framer Motion emits a PointerEvent on keyboard activation. jsdom 25 lacks it.
  vi.stubGlobal('PointerEvent', MouseEvent)
  const restart = vi.fn()
  const user = userEvent.setup()
  render(<TypingSurface text="cat dog" settings={defaultSettings} onRestart={restart} />)
  const input = screen.getByLabelText('Typing input')
  expect(document.activeElement).toBe(input)
  await user.tab()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Restart' }))
  await user.click(screen.getByRole('button', { name: 'Click here to focus' }))
  expect(document.activeElement).toBe(input)
  await user.keyboard('{Tab}{Enter}')
  expect(restart).toHaveBeenCalledTimes(1)
})

it('AC-02 AC-03 starts on first printable input, shows speed and ends once even while blurred', () => {
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })
  const finish = vi.fn()
  render(<TypingSurface text="cat dog" settings={{ ...defaultSettings, seconds: 15 }} onFinish={finish} />)
  const input = screen.getByLabelText('Typing input')
  fireEvent.keyDown(input, { key: 'Shift' })
  act(() => vi.advanceTimersByTime(16_000))
  expect(finish).not.toHaveBeenCalled()
  fireEvent.keyDown(input, { key: 'c' })
  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByText('sec left').parentElement?.textContent).toContain('14')
  expect(screen.getByText('WPM').parentElement?.textContent).toContain('12')
  fireEvent.blur(input)
  act(() => vi.advanceTimersByTime(15_000))
  expect(finish).toHaveBeenCalledTimes(1)
  expect(finish.mock.calls[0][1]).toBe(15_000)
})

it('AC-04 AC-15 preserves unaffected letter nodes, blocks paste and forwards keycodes to the keyboard', () => {
  const press = vi.fn()
  const finish = vi.fn()
  const { container } = render(<TypingSurface text="cat dog" settings={{ ...defaultSettings, mode: 'quote' }}
    keyboard={{ current: { press } }} onFinish={finish} />)
  const input = screen.getByLabelText('Typing input')
  const last = container.querySelector('.typing-word:last-child span:last-child')
  expect(last?.textContent).toBe('g')
  expect(fireEvent.paste(input, { clipboardData: { getData: () => 'cat dog' } })).toBe(false)
  expect(finish).not.toHaveBeenCalled()
  fireEvent.keyDown(input, { key: 'c', code: 'KeyC' })
  expect(press).toHaveBeenCalledWith('KeyC')
  for (const key of 'x d') fireEvent.keyDown(input, { key })
  expect(container.querySelector('[data-state="incorrect"]')?.textContent).toBe('a')
  expect(container.querySelector('[data-state="missed"]')?.textContent).toBe('t')
  expect(last).toBe(container.querySelector('.typing-word:last-child span:last-child'))
  fireEvent.input(input, { target: { value: 'og' }, inputType: 'insertText' })
  expect(finish).toHaveBeenCalledTimes(1)
  expect(finish.mock.calls[0][0].metrics(1000)).toMatchObject({ correct: 5, incorrect: 1, missed: 1 })
})

it('AC-04 withholds blind-mode error styling without losing actual error counts', () => {
  const finish = vi.fn()
  const { container } = render(<TypingSurface text="cat" settings={{ ...defaultSettings, mode: 'quote', blind: true }}
    onFinish={finish} />)
  const input = screen.getByLabelText('Typing input')
  for (const key of 'cut') fireEvent.keyDown(input, { key })
  expect(container.querySelector('[data-state="incorrect"]')).toBeNull()
  expect(finish.mock.calls[0][0].metrics(1000)).toMatchObject({ incorrect: 1 })
})
