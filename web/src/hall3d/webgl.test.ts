import { expect, test, vi } from 'vitest'
import { hasWebGL } from './webgl'

test('reports no WebGL when the browser has no WebGL context type (jsdom)', () => {
  expect(hasWebGL()).toBe(false)
})

test('reports WebGL when a context can be created', () => {
  vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {})
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as RenderingContext)
  expect(hasWebGL()).toBe(true)
  spy.mockRestore()
})

test('reports no WebGL when context creation throws', () => {
  vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {})
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(hasWebGL()).toBe(false)
  spy.mockRestore()
})
