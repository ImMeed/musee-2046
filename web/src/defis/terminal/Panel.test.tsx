import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import renderSource from '../../../../server/src/terminal/render.ts?raw'
import Panel from './Panel'
import { NUMERALS, PITCH, stops, ticketRows } from './ticket'

afterEach(cleanup)

test('the preview is the same ticket the curl root prints', () => {
  for (const row of NUMERALS) expect(renderSource).toContain(`'${row}'`)
  for (const line of PITCH) expect(renderSource).toContain(`'  ${line}'`)
  for (const { note } of stops('').slice(1)) expect(renderSource).toContain(`note: '${note}'`)
  for (const row of ticketRows()) {
    expect(row.reduce((sum, seg) => sum + Array.from(seg.text).length, 0)).toBe(79)
  }
})

test('lists every command for this origin and copies one', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const onClose = vi.fn()
  render(<Panel onClose={onClose} />)

  expect(screen.getByRole('heading', { name: 'Le musée dans votre terminal' })).toBeTruthy()
  const origin = window.location.origin
  for (const path of ['/salles', '/salle/climat', '/expo/ID']) {
    expect(screen.getByText(`curl ${origin}${path}`)).toBeTruthy()
  }
  expect(screen.getByText(`curl -X POST ${origin}/api/rooms/climat/light`)).toBeTruthy()

  fireEvent.click(screen.getAllByRole('button', { name: /^Copier/ })[1])
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(`curl ${origin}/salles`))
  expect(await screen.findByText('Commande copiée.')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Fermer le terminal' }))
  expect(onClose).toHaveBeenCalled()
})
