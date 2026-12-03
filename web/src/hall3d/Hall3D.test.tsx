import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { defis } from '../defis/registry'
import Hall3D from './Hall3D'

vi.mock('@react-three/fiber', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@react-three/fiber')>()),
  Canvas: () => <div data-testid="canvas" />,
}))

describe('Hall3D', () => {
  it('hides the canvas from assistive tech', () => {
    render(<Hall3D defis={defis} onOpen={() => {}} />)
    expect(screen.getByTestId('canvas').closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('exposes one keyboard button per défi that calls onOpen with id and element', () => {
    const onOpen = vi.fn()
    render(<Hall3D defis={defis} onOpen={onOpen} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(6)
    for (const defi of defis) {
      const button = screen.getByRole('button', { name: defi.label })
      fireEvent.click(button)
      expect(onOpen).toHaveBeenLastCalledWith(defi.id, button)
    }
    expect(onOpen).toHaveBeenCalledTimes(6)
  })
})
