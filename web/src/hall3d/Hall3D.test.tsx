import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defis } from '../defis/registry'
import Hall3D from './Hall3D'
import { GLIDE_MS } from './camera'

vi.mock('@react-three/fiber', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@react-three/fiber')>()),
  Canvas: () => <div data-testid="canvas" />,
}))

function reduceMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduce'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }))
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Hall3D', () => {
  it('hides the canvas from assistive tech', () => {
    render(<Hall3D defis={defis} focused={null} onOpen={() => {}} />)
    expect(screen.getByTestId('canvas').closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('exposes one keyboard button per défi, carrying data-defi', () => {
    render(<Hall3D defis={defis} focused={null} onOpen={() => {}} />)
    expect(screen.getAllByRole('button')).toHaveLength(6)
    for (const defi of defis) {
      expect(screen.getByRole('button', { name: defi.label }).dataset.defi).toBe(defi.id)
    }
  })

  it('opens the drawer only after the camera glide', () => {
    vi.useFakeTimers()
    const onOpen = vi.fn()
    render(<Hall3D defis={defis} focused={null} onOpen={onOpen} />)
    const button = screen.getByRole('button', { name: 'Le terminal' })
    fireEvent.click(button)
    act(() => vi.advanceTimersByTime(GLIDE_MS - 1))
    expect(onOpen).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('terminal', button)
  })

  it('a second choice during the glide replaces the first', () => {
    vi.useFakeTimers()
    const onOpen = vi.fn()
    render(<Hall3D defis={defis} focused={null} onOpen={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: 'Le terminal' }))
    act(() => vi.advanceTimersByTime(GLIDE_MS / 2))
    fireEvent.click(screen.getByRole('button', { name: 'Le gardien' }))
    act(() => vi.advanceTimersByTime(GLIDE_MS))
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('guard', screen.getByRole('button', { name: 'Le gardien' }))
  })

  it('cuts straight to the drawer with reduced motion', () => {
    reduceMotion()
    const onOpen = vi.fn()
    render(<Hall3D defis={defis} focused={null} onOpen={onOpen} />)
    for (const defi of defis) {
      const button = screen.getByRole('button', { name: defi.label })
      fireEvent.click(button)
      expect(onOpen).toHaveBeenLastCalledWith(defi.id, button)
    }
    expect(onOpen).toHaveBeenCalledTimes(6)
  })

  it('does not open anything if unmounted mid-glide', () => {
    vi.useFakeTimers()
    const onOpen = vi.fn()
    const { unmount } = render(<Hall3D defis={defis} focused={null} onOpen={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: 'Le panthéon' }))
    unmount()
    vi.advanceTimersByTime(GLIDE_MS * 2)
    expect(onOpen).not.toHaveBeenCalled()
  })
})
