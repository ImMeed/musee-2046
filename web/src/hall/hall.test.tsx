import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, test, vi } from 'vitest'
import { defis } from '../defis/registry'
import { hasWebGL } from '../hall3d/webgl'
import type { HallTarget } from '../hall3d/targets'
import { makeExhibit, mockApi } from '../test/fixtures'
import { renderApp } from '../test/render'
import DefisMenu from './DefisMenu'

interface Hall3DMockProps {
  focused: HallTarget | null
  highlights: Record<string, { id: string }>
  wings: { room: string; title: string }[]
  onOpen: (t: HallTarget, el: HTMLElement | null) => void
}

const hall3d = vi.hoisted(() => ({
  render: (props: Hall3DMockProps) => (
    <div
      data-testid="hall3d"
      data-focused={props.focused ? (props.focused.kind === 'defi' ? `defi:${props.focused.id}` : props.focused.kind) : ''}
      data-highlights={Object.values(props.highlights)
        .map((e) => e.id)
        .join()}
      data-wings={props.wings.map((w) => w.title).join()}
    >
      <button type="button" onClick={(e) => props.onOpen({ kind: 'wing', room: 'espace' }, e.currentTarget)}>
        3D aile espace
      </button>
      <button type="button" onClick={(e) => props.onOpen({ kind: 'highlight', room: 'sante', exhibitId: 'vaccins' }, e.currentTarget)}>
        3D vaccins
      </button>
      <button type="button" onClick={(e) => props.onOpen({ kind: 'defi', id: 'terminal' }, e.currentTarget)}>
        3D terminal
      </button>
    </div>
  ),
}))

vi.mock('../hall3d/Hall3D', () => ({
  default: (props: Hall3DMockProps) => hall3d.render(props),
}))

vi.mock('../hall3d/webgl', () => ({ hasWebGL: vi.fn(() => false) }))

beforeEach(() => {
  vi.mocked(hasWebGL).mockReturnValue(false)
})

const HALL_DEFIS = defis.filter((d) => d.id !== 'musee')
const plan = () => within(screen.getByRole('group', { name: 'Plan du hall' }))

test('the 2D hall shows every wing, défi object and highlight', async () => {
  mockApi()
  renderApp('/')
  expect(screen.getByRole('heading', { name: 'Musée 2046' })).toBeTruthy()
  expect(await plan().findByRole('link', { name: /Titre vaccins/ })).toBeTruthy()
  for (const [title, room] of [
    ['Santé', 'sante'],
    ['Espace', 'espace'],
    ['Numérique', 'numerique'],
    ['Climat', 'climat'],
    ['Société', 'societe'],
  ]) {
    expect(plan().getByRole('link', { name: title }).getAttribute('href')).toBe(`/salle/${room}`)
  }
  expect(plan().getByRole('link', { name: /Titre vaccins/ }).getAttribute('href')).toBe('/expo/vaccins')
  expect(plan().getByRole('link', { name: /Titre precoce/ }).getAttribute('href')).toBe('/expo/precoce')
  expect(plan().getAllByRole('link')).toHaveLength(7)
  expect(plan().getAllByRole('button').map((b) => b.dataset.defi)).toEqual(['docagent', 'visitors', 'halloffame', 'terminal', 'guard'])
  for (const defi of HALL_DEFIS) expect(plan().getByRole('button', { name: defi.label })).toBeTruthy()
})

test('rooms are reachable before the museum loads, without highlights', () => {
  mockApi()
  renderApp('/')
  expect(plan().getAllByRole('link')).toHaveLength(5)
})

test('a room without exhibits has no highlight link', async () => {
  mockApi({ exhibits: [makeExhibit({ id: 'seul', room: 'sante' })] })
  renderApp('/')
  expect(await plan().findByRole('link', { name: /Titre seul/ })).toBeTruthy()
  expect(plan().getAllByRole('link')).toHaveLength(6)
})

test('les salles stays reachable from the Défis menu only', () => {
  mockApi()
  renderApp('/')
  expect(plan().queryByRole('button', { name: 'Les salles' })).toBeNull()
  const menu = within(screen.getByRole('navigation', { name: 'Défis' }))
  expect(menu.getByRole('link', { name: 'Les salles' }).getAttribute('href')).toBe('/?defi=musee')
})

test('a 2D wing leads to its room', async () => {
  mockApi()
  renderApp('/')
  fireEvent.click(plan().getByRole('link', { name: 'Espace' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Espace' })).toBeTruthy()
})

test('clicking a défi object opens its panel in a modal dialog', async () => {
  mockApi()
  renderApp('/')
  fireEvent.click(screen.getByRole('button', { name: 'Le terminal' }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog.getAttribute('aria-modal')).toBe('true')
  expect(await within(dialog).findByRole('heading', { name: 'Le terminal' })).toBeTruthy()
})

test('Escape closes the drawer and returns focus to the défi object', async () => {
  mockApi()
  renderApp('/')
  const guard = screen.getByRole('button', { name: 'Le gardien' })
  guard.focus()
  fireEvent.click(guard)
  await screen.findByRole('dialog')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(guard)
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

test('closing a drawer opened from the Défis menu returns focus to the menu link', async () => {
  mockApi()
  renderApp('/?defi=musee')
  await screen.findByRole('dialog')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Les salles' }))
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

test('with WebGL the 3D hall is the default entrance, fed with wings and highlights', async () => {
  vi.mocked(hasWebGL).mockReturnValue(true)
  mockApi()
  renderApp('/')
  const hall = await screen.findByTestId('hall3d')
  expect(screen.queryByRole('group', { name: 'Plan du hall' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Vue 2D' }).getAttribute('aria-pressed')).toBe('false')
  expect(hall.dataset.wings).toBe('Santé,Espace,Numérique,Climat,Société')
  await waitFor(() => expect(screen.getByTestId('hall3d').dataset.highlights).toBe('precoce,vaccins'))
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
  expect((await screen.findByTestId('hall3d')).dataset.focused).toBe('defi:guard')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.getByTestId('hall3d').dataset.focused).toBe(''))
})

test('les salles opens its drawer without moving the 3D camera', async () => {
  vi.mocked(hasWebGL).mockReturnValue(true)
  mockApi()
  renderApp('/?defi=musee')
  await screen.findByRole('dialog')
  expect(screen.getByTestId('hall3d').dataset.focused).toBe('')
})

test('a 3D wing opens its panel in the hall, with the way into its room', async () => {
  vi.mocked(hasWebGL).mockReturnValue(true)
  mockApi()
  renderApp('/')
  const trigger = await screen.findByRole('button', { name: '3D aile espace' })
  fireEvent.click(trigger)
  const panel = await screen.findByRole('dialog', { name: 'Espace' })
  expect(screen.getByTestId('hall3d').dataset.focused).toBe('wing')
  expect(within(panel).getByRole('link', { name: 'Entrer dans la salle →' }).getAttribute('href')).toBe('/salle/espace')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByTestId('hall3d').dataset.focused).toBe('')
  expect(document.activeElement).toBe(trigger)
})

test('a 3D highlight opens its exhibit beside the scene', async () => {
  vi.mocked(hasWebGL).mockReturnValue(true)
  mockApi()
  renderApp('/')
  fireEvent.click(await screen.findByRole('button', { name: '3D vaccins' }))
  const panel = await screen.findByRole('dialog', { name: 'Titre vaccins' })
  expect(within(panel).getByRole('link', { name: 'Lire la fiche complète →' }).getAttribute('href')).toBe('/expo/vaccins')
  expect(screen.getByTestId('hall3d')).toBeTruthy()
})

test('a 3D défi opens its drawer and gets focus back when it closes', async () => {
  vi.mocked(hasWebGL).mockReturnValue(true)
  mockApi()
  renderApp('/')
  const trigger = await screen.findByRole('button', { name: '3D terminal' })
  fireEvent.click(trigger)
  await screen.findByRole('dialog')
  expect(screen.getByTestId('hall3d').dataset.focused).toBe('defi:terminal')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(trigger)
})

test('a failing 3D hall falls back to the 2D hall', async () => {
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
    expect(plan().getByRole('link', { name: 'Climat' })).toBeTruthy()
  } finally {
    hall3d.render = original
    quiet.mockRestore()
  }
})
