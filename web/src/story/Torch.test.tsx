import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import App from '../App'
import { mockApi } from '../test/fixtures'
import { MuseumProvider } from '../shared/museum'
import { LIGHTS_KEY } from './storage'
import Torch from './Torch'

function mockMedia(matching: string[]) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matching.some((m) => query.includes(m)),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

test('dims the room by default and never covers pointer events', () => {
  render(<Torch />)
  const overlay = screen.getByTestId('torch-overlay')
  expect(overlay.className).toContain('pointer-events-none')
  expect(overlay.className).toContain('bg-night/55')
  const button = screen.getByRole('button', { name: 'Allumer la lumière' })
  expect(button.getAttribute('aria-pressed')).toBe('false')
  expect(button.className).toContain('right-6')
  expect(button.className).not.toContain('left-4')
})

test('the toggle switches aria-pressed, removes the overlay and persists', () => {
  const { unmount } = render(<Torch />)
  fireEvent.click(screen.getByRole('button', { name: 'Allumer la lumière' }))
  const button = screen.getByRole('button', { name: 'Éteindre la lumière' })
  expect(button.getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByTestId('torch-overlay')).toBeNull()
  expect(localStorage.getItem(LIGHTS_KEY)).toBe('on')

  unmount()
  render(<Torch />)
  expect(screen.getByRole('button', { name: 'Éteindre la lumière' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByTestId('torch-overlay')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Éteindre la lumière' }))
  expect(localStorage.getItem(LIGHTS_KEY)).toBe('off')
  expect(screen.getByTestId('torch-overlay')).toBeTruthy()
})

test('the torch follows the pointer, throttled by animation frame', () => {
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
  render(<Torch />)
  const overlay = screen.getByTestId('torch-overlay')
  fireEvent.pointerMove(window, { clientX: 120, clientY: 80 })
  fireEvent.pointerMove(window, { clientX: 300, clientY: 200 })
  expect(frames).toHaveLength(1)
  frames[0](0)
  expect(overlay.style.getPropertyValue('--torch-x')).toBe('300px')
  expect(overlay.style.getPropertyValue('--torch-y')).toBe('200px')
})

test('absent under prefers-reduced-motion', () => {
  mockMedia(['prefers-reduced-motion'])
  render(<Torch />)
  expect(screen.queryByTestId('torch-overlay')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
})

test('absent for coarse pointers', () => {
  mockMedia(['pointer: coarse'])
  render(<Torch />)
  expect(screen.queryByTestId('torch-overlay')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
})

test('App mounts the torch on the hall route only', async () => {
  mockApi()
  const hall = render(
    <MemoryRouter initialEntries={['/']}>
      <MuseumProvider>
        <App />
      </MuseumProvider>
    </MemoryRouter>,
  )
  expect(screen.getByTestId('torch-overlay')).toBeTruthy()
  hall.unmount()

  render(
    <MemoryRouter initialEntries={['/salles']}>
      <MuseumProvider>
        <App />
      </MuseumProvider>
    </MemoryRouter>,
  )
  expect(screen.queryByTestId('torch-overlay')).toBeNull()
})
