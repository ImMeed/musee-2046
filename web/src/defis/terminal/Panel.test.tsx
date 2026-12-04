import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import ticketSource from '../../../../server/src/terminal/ticket.ts?raw'
import { MuseumProvider } from '../../shared/museum'
import { mockApi } from '../../test/fixtures'
import Panel from './Panel'
import { NUMERALS, PITCH, stops, ticketRows } from './ticket'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const renderPanel = (onClose = vi.fn()) =>
  render(
    <MuseumProvider>
      <Panel onClose={onClose} />
    </MuseumProvider>,
  )

test('the preview is the same ticket the curl root prints', () => {
  for (const row of NUMERALS) expect(ticketSource).toContain(`'${row}'`)
  for (const line of PITCH) expect(ticketSource).toContain(`'  ${line}'`)
  for (const { note } of stops('').slice(1, 5)) expect(ticketSource).toContain(`note: '${note}'`)
  for (const row of ticketRows()) {
    expect(row.reduce((sum, seg) => sum + Array.from(seg.text).length, 0)).toBe(79)
  }
})

test('lists every command for this origin with a real exhibit, and copies one', async () => {
  mockApi()
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const onClose = vi.fn()
  renderPanel(onClose)

  expect(screen.getByRole('heading', { name: 'Le terminal' })).toBeTruthy()
  const origin = window.location.origin
  expect(screen.getByText(`curl -sL --max-time 10 ${origin}`)).toBeTruthy()
  expect(screen.getByText(`curl -sL ${origin}/salles`)).toBeTruthy()
  expect(screen.getByText(`curl -sL ${origin}/credits`)).toBeTruthy()
  // The fixtures have no "climat" room, so the first room by order is used.
  expect(await screen.findByText(`curl -sL ${origin}/salle/sante`)).toBeTruthy()
  expect(await screen.findByText(`curl -sL ${origin}/expo/vaccins`)).toBeTruthy()
  expect(screen.getByText(`curl -X POST ${origin}/api/rooms/sante/light`)).toBeTruthy()

  fireEvent.click(screen.getAllByRole('button', { name: /^Copier/ })[1])
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(`curl -sL ${origin}/salles`))
  expect(await screen.findByText('Commande copiée.')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
  expect(onClose).toHaveBeenCalled()
})

test('shows which rooms are lit and relights one through the shared state', async () => {
  const fetchMock = mockApi({ litRooms: ['espace'] })
  renderPanel()

  const espace = (await screen.findByText('Espace')).closest('li')!
  const sante = (await screen.findByText('Santé')).closest('li')!
  await waitFor(() => expect(within(espace).getByText(/allumée/)).toBeTruthy())
  expect(within(espace).queryByRole('button')).toBeNull()
  expect(within(sante).getByText(/éteinte/)).toBeTruthy()

  fireEvent.click(within(sante).getByRole('button', { name: /Rallumer/ }))
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith('/api/rooms/sante/light', expect.objectContaining({ method: 'POST' })),
  )
  await waitFor(() => expect(within(sante).getByText(/allumée/)).toBeTruthy())
  expect(await screen.findByText(/Salle Santé rallumée/)).toBeTruthy()
})
