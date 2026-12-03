import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { defis } from '../defis/registry'
import { mockApi } from '../test/fixtures'
import { renderApp } from '../test/render'
import DefisMenu from './DefisMenu'

vi.mock('../hall3d/Hall3D', () => ({
  default: () => <div data-testid="hall3d">3D</div>,
}))

test('the hall shows six hotspot buttons named by label', async () => {
  mockApi()
  renderApp('/')
  expect(screen.getByRole('heading', { name: 'Musée 2046' })).toBeTruthy()
  for (const defi of defis) {
    expect(screen.getByRole('button', { name: defi.label })).toBeTruthy()
  }
  expect(screen.getAllByRole('button', { name: /^(?!Vue 3D)/ }).length).toBe(6)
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

test('the 3D view is opt-in and replaces the 2D hotspots', async () => {
  mockApi()
  renderApp('/')
  expect(screen.queryByTestId('hall3d')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Vue 3D' }))
  expect(await screen.findByTestId('hall3d')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Le gardien' })).toBeNull()
})
