import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import type { ExhibitDraft } from '../../shared/types'
import Panel from './Panel'

const { addExhibit } = vi.hoisted(() => ({ addExhibit: vi.fn() }))
vi.mock('../../shared/museum', () => ({ useMuseum: () => ({ addExhibit }) }))
import type { ReviewResponse } from './types'

const draft: ExhibitDraft = {
  title: 'Le télescope Euclid',
  year: 2023,
  room: 'espace',
  kind: 'real',
  summary: 'Euclid cartographie le cosmos sombre.',
  body: 'Premier paragraphe.',
  sources: ['https://example.org/euclid'],
}

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }))

const review = (over: Partial<ReviewResponse> = {}): ReviewResponse => ({
  draft,
  issues: [{ level: 'warning', message: 'Titre très proche de « James-Webb » : doublon possible.' }],
  summary: 'Le télescope Euclid\nSalle Espace · 2023',
  ...over,
})

function mockFetch(...responses: Promise<Response>[]) {
  const fn = vi.fn()
  for (const r of responses) fn.mockReturnValueOnce(r)
  vi.stubGlobal('fetch', fn)
  return fn
}

const analyse = (text = 'Euclid a été lancé en 2023.') => {
  fireEvent.change(screen.getByLabelText(/Texte à transformer/), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyser' }))
}

test('analyse shows the draft, the issues and the summary', async () => {
  const fetchMock = mockFetch(json(review()))
  render(<Panel onClose={() => {}} />)
  analyse()
  expect(await screen.findByText(/doublon possible/)).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Nouvelle fiche' })).toBeTruthy()
  expect(screen.getAllByText('Le télescope Euclid', { exact: false }).length).toBeGreaterThan(0)
  const [url, init] = fetchMock.mock.calls[0]!
  expect(url).toBe('/api/docagent/review')
  expect(JSON.parse(init.body as string)).toEqual({ text: 'Euclid a été lancé en 2023.' })
})

test('an instruction shows a before/after diff', async () => {
  const fetchMock = mockFetch(
    json(review()),
    json(review({ draft: { ...draft, title: 'Euclid' }, issues: [] })),
  )
  render(<Panel onClose={() => {}} />)
  analyse()
  await screen.findByRole('heading', { name: 'Nouvelle fiche' })
  fireEvent.change(screen.getByLabelText(/Votre demande/), { target: { value: 'Raccourcis le titre' } })
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))

  const diff = await screen.findByRole('heading', { name: 'Modifications proposées' })
  const section = diff.closest('section')!
  expect(within(section).getByText('Le télescope Euclid').tagName).toBe('DEL')
  expect(within(section).getByText('Euclid').tagName).toBe('INS')
  expect(within(section).getByText(/Inchangé/).textContent).toContain('Année')

  const body = JSON.parse(fetchMock.mock.calls[1]![1].body as string)
  expect(body).toMatchObject({ instruction: 'Raccourcis le titre', draft })
  expect(screen.getByText('Raccourcis le titre')).toBeTruthy()
})

test('accept adds the draft through the museum and links to the exhibit', async () => {
  mockFetch(json(review({ issues: [] })))
  addExhibit.mockResolvedValueOnce({ ...draft, id: 'le-telescope-euclid', addedBy: 'docagent' })
  render(<Panel onClose={() => {}} />)
  analyse()
  await screen.findByRole('heading', { name: 'Nouvelle fiche' })
  fireEvent.click(screen.getByRole('button', { name: 'Accepter' }))

  const link = await screen.findByRole('link', { name: /le-telescope-euclid/ })
  expect(link.getAttribute('href')).toBe('/expo/le-telescope-euclid')
  expect(addExhibit).toHaveBeenCalledWith(draft)
})

test('accept is disabled while the draft has errors', async () => {
  mockFetch(json(review({ issues: [{ level: 'error', message: 'Aucune source : exigée.' }] })))
  render(<Panel onClose={() => {}} />)
  analyse()
  await screen.findByText(/Aucune source/)
  expect((screen.getByRole('button', { name: 'Accepter' }) as HTMLButtonElement).disabled).toBe(true)
})

test('shows the server error message', async () => {
  mockFetch(json({ error: 'Le conservateur est très sollicité.' }, 503))
  render(<Panel onClose={() => {}} />)
  analyse()
  expect((await screen.findByRole('alert')).textContent).toContain('très sollicité')
})

test('imports a text file into the textarea', async () => {
  render(<Panel onClose={() => {}} />)
  const file = new File(['Contenu importé'], 'note.md', { type: 'text/markdown' })
  fireEvent.change(screen.getByLabelText(/importer un fichier/), { target: { files: [file] } })
  await waitFor(() =>
    expect((screen.getByLabelText(/Texte à transformer/) as HTMLTextAreaElement).value).toBe('Contenu importé'),
  )
})

test('exports Markdown through a Blob download', async () => {
  mockFetch(json(review()))
  const createObjectURL = vi.fn(() => 'blob:x')
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }))
  render(<Panel onClose={() => {}} />)
  analyse()
  await screen.findByRole('heading', { name: 'Nouvelle fiche' })
  fireEvent.click(screen.getByRole('button', { name: 'Exporter en Markdown' }))
  expect(createObjectURL).toHaveBeenCalledOnce()
})
