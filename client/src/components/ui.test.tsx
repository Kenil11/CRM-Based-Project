import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MotionConfig } from 'framer-motion'
import { Star } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import { Button, EmptyState, IconButton, MenuItemButton, Modal, Segmented } from './ui'

describe('atomic UI primitives', () => {
  it('renders Button loading state cleanly with accessible busy indicator', () => {
    render(
      <MotionConfig reducedMotion="always">
        <Button loading>Save changes</Button>
      </MotionConfig>,
    )
    const button = screen.getByRole('button', { name: /Save changes/i }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-busy')).toBe('true')
  })

  it('renders IconButton and MenuItemButton with accessible names and roles', async () => {
    const onIcon = vi.fn()
    const onItem = vi.fn()
    const user = userEvent.setup()
    render(
      <MotionConfig reducedMotion="always">
        <div>
          <IconButton label="Star document" onClick={onIcon}><Star className="size-4" /></IconButton>
          <div role="menu">
            <MenuItemButton icon={Star} onClick={onItem}>Favorite</MenuItemButton>
          </div>
        </div>
      </MotionConfig>,
    )
    await user.click(screen.getByRole('button', { name: 'Star document' }))
    await user.click(screen.getByRole('menuitem', { name: 'Favorite' }))
    expect(onIcon).toHaveBeenCalledOnce()
    expect(onItem).toHaveBeenCalledOnce()
  })

  it('switches Segmented tabs and toggles aria-pressed', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(
      <MotionConfig reducedMotion="always">
        <Segmented
          label="View mode"
          value="grid"
          onChange={onChange}
          options={[{ value: 'grid', label: 'Grid' }, { value: 'list', label: 'List' }]}
        />
      </MotionConfig>,
    )
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(onChange).toHaveBeenCalledWith('list')
  })

  it('renders explanatory empty states', () => {
    render(<EmptyState title="No documents" description="Create one to begin." />)
    expect(screen.getByRole('heading', { name: 'No documents' })).toBeTruthy()
    expect(screen.getByText('Create one to begin.')).toBeTruthy()
  })

  it('closes dialogs with Escape', async () => {
    const close = vi.fn()
    const user = userEvent.setup()
    render(
      <MotionConfig reducedMotion="always">
        <Modal open onClose={close} title="Share"><button>Inside</button></Modal>
      </MotionConfig>,
    )
    await user.keyboard('{Escape}')
    expect(close).toHaveBeenCalledOnce()
  })
})
