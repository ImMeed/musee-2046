import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getGuardMood, setGuardMood, useGuardMood, visorColor, visorFlicker } from './guardMood'
import type { GuardMood } from './guardMood'

afterEach(() => setGuardMood('idle'))

test('starts idle and getGuardMood reflects the last set value', () => {
  expect(getGuardMood()).toBe('idle')
  setGuardMood('thinking')
  expect(getGuardMood()).toBe('thinking')
})

test('useGuardMood re-renders subscribers when the mood changes', () => {
  const { result } = renderHook(() => useGuardMood())
  expect(result.current).toBe('idle')
  act(() => setGuardMood('speaking'))
  expect(result.current).toBe('speaking')
  act(() => setGuardMood('verdict:IA'))
  expect(result.current).toBe('verdict:IA')
})

test('setting the same mood does not re-render subscribers', () => {
  let renders = 0
  renderHook(() => {
    renders += 1
    return useGuardMood()
  })
  const before = renders
  act(() => setGuardMood('idle'))
  expect(renders).toBe(before)
})

test('an unmounted hook stops listening', () => {
  const spy = vi.fn()
  const { unmount } = renderHook(() => {
    spy()
    return useGuardMood()
  })
  unmount()
  spy.mockClear()
  setGuardMood('thinking')
  expect(spy).not.toHaveBeenCalled()
})

test('visorColor maps verdicts to colours and everything else to bone', () => {
  expect(visorColor('verdict:humain')).toBe('#ffb347')
  expect(visorColor('verdict:IA')).toBe('#5ee6e0')
  const others: GuardMood[] = ['idle', 'thinking', 'speaking', 'verdict:indécis']
  for (const m of others) expect(visorColor(m)).toBe('#ece8df')
})

test('visorFlicker is true only for an undecided verdict', () => {
  expect(visorFlicker('verdict:indécis')).toBe(true)
  const others: GuardMood[] = ['idle', 'thinking', 'speaking', 'verdict:humain', 'verdict:IA']
  for (const m of others) expect(visorFlicker(m)).toBe(false)
})
