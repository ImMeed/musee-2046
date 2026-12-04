import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, test, vi } from 'vitest'
import { defis } from '../defis/registry'
import { hasWebGL } from '../hall3d/webgl'
import type { HallTarget } from '../hall3d/targets'
import { mockApi } from '../test/fixtures'
import { renderApp } from '../test/render'
import DefisMenu from './DefisMenu'

interface Hall3DMockProps {
  focused: HallTarget | null
  highlights: Record<string, { id: string }>
  wings: { room: string; title: string }[]
  onOpen: (t: HallTarget, el: HTMLElement | null) => void
  onVisit?: () => void
  skyView?: boolean
}

const hall3d = vi.hoisted(() => ({
  render: (props: Hall3DMockProps) => (
    <div
      data-testid="hall3d"
      data-focused={props.focused ? (props.focused.kind === 'defi' ? `defi:${props.focused.id}` : props.focused.kind) : ''}
      data-sky={String(Boolean(props.skyView))}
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
      <button type="button" onClick={() => props.onVisit?.()}>
        3D visite
      </button>
    </div>
  ),
}))

vi.mock('../hall3d/Hall3D', () => ({
  default: (props: Hall3DMockProps) => hall3d.render(props),
}))

vi.mock('../tour/TourCanvas', () => ({ default: () => null }))

vi.mock('../hall3d/webgl', () => ({ hasWebGL: vi.fn(() => true) }))

beforeEach(() => {
  vi.mocked(hasWebGL).mockReturnValue(true)
})

test('the 3D hall is the entrance without Vue 2D or a 2D floorplan', async () => {
  mockApi()
  renderApp('/')
  const hall = await screen.findByTestId('hall3d')
  expect(screen.getByRole('heading', { name: 'Musée 2046' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Vue 2D' })).toBeNull()
  expect(screen.queryByRole('group', { name: 'Plan du hall' })).toBeNull()
  const footer = screen.getByRole('contentinfo')
  expect(footer.className).toContain('glass')
  expect(footer.className).toContain('w-fit')
  expect(footer.className).not.toContain('inset-x-0')
  expect(hall.dataset.wings).toBe('Santé,Espace,Numérique,Climat,Société')
  await waitFor(() => expect(screen.getByTestId('hall3d').dataset.highlights).toBe('precoce,vaccins'))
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

test('les salles opens its drawer without moving the 3D camera and returns focus on Escape', async () => {
  mockApi()
  renderApp('/?defi=musee')
  await screen.findByRole('dialog')
  expect(screen.getByTestId('hall3d').dataset.focused).toBe('')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Les salles' }))
})

test('/?defi=guard opens the guard panel directly and frames the sentinel', async () => {
  mockApi()
  renderApp('/?defi=guard')
  const dialog = await screen.findByRole('dialog')
  expect(await within(dialog).findByRole('heading', { name: 'Le gardien' })).toBeTruthy()
  expect(screen.getByTestId('hall3d').dataset.focused).toBe('defi:guard')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.getByTestId('hall3d').dataset.focused).toBe(''))
})

test('an unknown défi id opens nothing', () => {
  mockApi()
  renderApp('/?defi=nope')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('a 3D wing opens its panel in the hall, with the way into its room', async () => {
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
  mockApi()
  renderApp('/')
  fireEvent.click(await screen.findByRole('button', { name: '3D vaccins' }))
  const panel = await screen.findByRole('dialog', { name: 'Titre vaccins' })
  expect(within(panel).getByRole('link', { name: 'Lire la fiche complète →' }).getAttribute('href')).toBe('/expo/vaccins')
  expect(screen.getByTestId('hall3d')).toBeTruthy()
})

test('a 3D défi opens its modal drawer, closes cleanly, and returns focus to the trigger', async () => {
  mockApi()
  renderApp('/')
  const trigger = await screen.findByRole('button', { name: '3D terminal' })
  fireEvent.click(trigger)
  const dialog = await screen.findByRole('dialog')
  expect(dialog.getAttribute('aria-modal')).toBe('true')
  expect(await within(dialog).findByRole('heading', { name: 'Le terminal' })).toBeTruthy()
  expect(screen.getByTestId('hall3d').dataset.focused).toBe('defi:terminal')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Fermer le défi' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(trigger)

  fireEvent.click(trigger)
  await screen.findByRole('dialog')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(trigger)
})

test('without WebGL the canvas falls back cleanly without Vue 2D or a 2D floorplan', () => {
  vi.mocked(hasWebGL).mockReturnValue(false)
  mockApi()
  renderApp('/')
  expect(screen.queryByTestId('hall3d')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Vue 2D' })).toBeNull()
  expect(screen.queryByRole('group', { name: 'Plan du hall' })).toBeNull()
  expect(screen.getByRole('heading', { name: 'Musée 2046' })).toBeTruthy()
  expect(screen.getByRole('navigation', { name: 'Défis' })).toBeTruthy()
})

test('a failing 3D canvas falls back cleanly without Vue 2D or a 2D floorplan', async () => {
  const original = hall3d.render
  hall3d.render = () => {
    throw new Error('WebGL context lost')
  }
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    mockApi()
    renderApp('/')
    await waitFor(() => expect(screen.queryByTestId('hall3d')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Vue 2D' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Plan du hall' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Musée 2046' })).toBeTruthy()
    expect(screen.getByRole('navigation', { name: 'Défis' })).toBeTruthy()
  } finally {
    hall3d.render = original
    quiet.mockRestore()
  }
})

test('clicking the 3D VisitPlus trigger navigates to /visite', async () => {
  mockApi()
  renderApp('/')
  fireEvent.click(await screen.findByRole('button', { name: '3D visite' }))
  expect(await screen.findByText('Galerie Espace')).toBeTruthy()
})

test('scrolling up at the entrance frames the Solar System full-screen and returns on action', async () => {
  mockApi()
  renderApp('/')
  const hall = await screen.findByTestId('hall3d')
  expect(hall.dataset.sky).toBe('false')

  fireEvent.wheel(window, { deltaY: -40 })
  expect(hall.dataset.sky).toBe('true')
  expect(screen.getByRole('button', { name: '↓ Revenir au hall' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Système solaire' }).getAttribute('aria-current')).toBe('step')

  fireEvent.click(screen.getByRole('button', { name: '↓ Revenir au hall' }))
  expect(hall.dataset.sky).toBe('false')
  expect(screen.queryByRole('button', { name: '↓ Revenir au hall' })).toBeNull()

  fireEvent.wheel(window, { deltaY: -40 })
  expect(hall.dataset.sky).toBe('true')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(hall.dataset.sky).toBe('false')
})
