import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, test, vi } from 'vitest'
import { defis } from '../defis/registry'
import type { DefiId } from '../defis/registry'
import { hasWebGL } from '../hall3d/webgl'
import { mockApi } from '../test/fixtures'
import { renderApp } from '../test/render'
import DefisMenu from './DefisMenu'

const hall3d = vi.hoisted(() => ({
  render: (props: { focused: string | null }) => <div data-testid="hall3d" data-focused={props.focused ?? ''} />,
}))

vi.mock('../hall3d/Hall3D', () => ({
  default: (props: { focused: DefiId | null }) => hall3d.render(props),
}))

vi.mock('../hall3d/webgl', () => ({ hasWebGL: vi.fn(() => false) }))

beforeEach(() => {
  vi.mocked(hasWebGL).mockReturnValue(false)
})

test('the hall shows six hotspot buttons named by label', async () => {
  mockApi()
  renderApp('/')
  expect(screen.getByRole('heading', { name: 'Musée 2046' })).toBeTruthy()
  for (const defi of defis) {
    expect(screen.getByRole('button', { name: defi.label })).toBeTruthy()
  }
  expect(screen.getAllByRole('button')).toHaveLength(6)
})

test('hotspots are positioned by their percentage coordinates', () => {
  mockApi()
  renderApp('/')
  const guard = screen.getByRole('button', { name: 'Le gardien' })
  expect(guard.style.left).toBe('18%')
  expect(guard.style.top).toBe('62%')
})

test('clicking a hotspot opens its panel in a modal dialog', async () => {
  mockApi()
  renderApp('/')
  fireEvent.click(screen.getByRole('button', { name: 'Le terminal' }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog.getAttribute('aria-modal')).toBe('true')
  expect(await within(dialog).findByRole('heading', { name: 'Le terminal' })).toBeTruthy()
})

test('Escape closes the drawer and returns focus to the hotspot', async () => {
  mockApi()
  renderApp('/')
  const hotspot = screen.getByRole('button', { name: 'Le gardien' })
  hotspot.focus()
  fireEvent.click(hotspot)
  await screen.findByRole('dialog')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(hotspot)
})

test('the panel close button closes the drawer', async () => {
  mockApi()
  renderApp('/')
  fireEvent.click(screen.getByRole('button', { name: 'Le panthéon' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(await within(dialog).findByRole('button', { name: 'Fermer' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Le panthéon' }))
})

test('/?defi=guard opens the guard panel directly', async () => {
  mockApi()
  renderApp('/?defi=guard')
  const dialog = await screen.findByRole('dialog')
  expect(await within(dialog).findByRole('heading', { name: 'Le gardien' })).toBeTruthy()
})

test('an unknown défi id opens nothing', () => {
  mockApi()
  renderApp('/?defi=nope')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('DefisMenu lists the six défis as links', () => {
  render(
    <MemoryRouter>
      <DefisMenu />
    </MemoryRouter>,
  )
  const links = screen.getAllByRole('link')
  expect(links.map((a) => a.getAttribute('href'))).toEqual(defis.map((d) => `/?defi=${d.id}`))
})

test('without WebGL the 2D hall is shown and there is no view switch', () => {
  mockApi()
  renderApp('/')
  expect(screen.queryByTestId('hall3d')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Vue 2D' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Le gardien' }).dataset.defi).toBe('guard')
})

test('with WebGL the 3D hall is the default entrance', async () => {
  vi.mocked(hasWebGL).mockReturnValue(true)
  mockApi()
  renderApp('/')
  expect(await screen.findByTestId('hall3d')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Le gardien' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Vue 2D' }).getAttribute('aria-pressed')).toBe('false')
})

test('the Vue 2D switch swaps to the 2D hall and is remembered', async () => {
  vi.mocked(hasWebGL).mockReturnValue(true)
  mockApi()
  const { unmount } = renderApp('/')
  await screen.findByTestId('hall3d')
  fireEvent.click(screen.getByRole('button', { name: 'Vue 2D' }))
  expect(screen.queryByTestId('hall3d')).toBeNull()
  expect(screen.getByRole('button', { name: 'Le gardien' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Vue 2D' }).getAttribute('aria-pressed')).toBe('true')
  unmount()
  renderApp('/')
  expect(screen.getByRole('button', { name: 'Le gardien' })).toBeTruthy()
  expect(screen.queryByTestId('hall3d')).toBeNull()
})

test('the open défi is passed to the 3D hall so the camera can frame it', async () => {
  vi.mocked(hasWebGL).mockReturnValue(true)
  mockApi()
  renderApp('/?defi=guard')
  expect((await screen.findByTestId('hall3d')).dataset.focused).toBe('guard')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.getByTestId('hall3d').dataset.focused).toBe(''))
})

test('a failing 3D hall falls back to the 2D hotspots', async () => {
  vi.mocked(hasWebGL).mockReturnValue(true)
  const original = hall3d.render
  hall3d.render = () => {
    throw new Error('WebGL context lost')
  }
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    mockApi()
    renderApp('/')
    expect(await screen.findByRole('button', { name: 'Le gardien' })).toBeTruthy()
  } finally {
    hall3d.render = original
    quiet.mockRestore()
  }
})
