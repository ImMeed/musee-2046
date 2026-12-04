import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import WakeUp from './WakeUp'
import { AWAKE_KEY, replayWakeUp } from './storage'

function mockReducedMotion(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

afterEach(() => {
  vi.useRealTimers()
})

test('shows on first visit with a labelled dialog and a skip button', () => {
  render(<WakeUp force />)
  const dialog = screen.getByRole('dialog', { name: 'Réveil du musée' })
  expect(dialog).toBeTruthy()
  expect(document.activeElement).toBe(dialog)
  expect(screen.getByRole('button', { name: 'Passer' })).toBeTruthy()
})

test('any key skips it and remembers it', () => {
  render(<WakeUp force />)
  fireEvent.keyDown(document, { key: 'a' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(localStorage.getItem(AWAKE_KEY)).toBe('1')
})

test('the Passer button skips it', () => {
  render(<WakeUp force />)
  fireEvent.click(screen.getByRole('button', { name: 'Passer' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(localStorage.getItem(AWAKE_KEY)).toBe('1')
})

test('is not shown when already seen', () => {
  localStorage.setItem(AWAKE_KEY, '1')
  render(<WakeUp force />)
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('does not render in test mode without force', () => {
  render(<WakeUp />)
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('plays the sequence and completes within 6 seconds', () => {
  vi.useFakeTimers()
  render(<WakeUp force />)
  act(() => void vi.advanceTimersByTime(1000))
  expect(screen.queryByText(/ils s'effacent/)).toBeNull()
  act(() => void vi.advanceTimersByTime(1700))
  expect(screen.getByText(/23 % … ils s'effacent/)).toBeTruthy()
  act(() => void vi.advanceTimersByTime(3300))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(localStorage.getItem(AWAKE_KEY)).toBe('1')
})

test('reduced motion shows the final text statically with an Entrer button', () => {
  mockReducedMotion(true)
  render(<WakeUp force />)
  expect(screen.getByText(/23 % … ils s'effacent/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Entrer' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('returns focus to the previously focused element', () => {
  const opener = document.createElement('button')
  document.body.append(opener)
  opener.focus()
  render(<WakeUp force />)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.activeElement).toBe(opener)
  opener.remove()
})

test('can be replayed', () => {
  localStorage.setItem(AWAKE_KEY, '1')
  render(<WakeUp force />)
  expect(screen.queryByRole('dialog')).toBeNull()
  act(() => replayWakeUp())
  expect(screen.getByRole('dialog')).toBeTruthy()
})
