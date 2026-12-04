import { vi } from 'vitest'
import type { Exhibit, Room, RoomId } from '../shared/types'

export const rooms: Room[] = [
  { id: 'espace', title: 'Espace', theme: 'Conquêtes spatiales', order: 2 },
  { id: 'sante', title: 'Santé', theme: 'Soigner le monde', order: 1 },
]

export function makeExhibit(over: Partial<Exhibit> & { id: string }): Exhibit {
  return {
    title: `Titre ${over.id}`,
    year: 2020,
    room: 'sante',
    kind: 'real',
    summary: `Résumé ${over.id}`,
    body: 'Premier paragraphe.\n\nSecond paragraphe.',
    sources: ['https://example.org/source'],
    addedBy: 'team',
    ...over,
  }
}

export const exhibits: Exhibit[] = [
  makeExhibit({ id: 'tardif', room: 'espace', year: 2040, kind: 'imagined', sources: [] }),
  makeExhibit({ id: 'precoce', room: 'espace', year: 2012 }),
  makeExhibit({ id: 'vaccins', room: 'sante', year: 2021, sources: ['https://example.org/a', 'https://example.org/b'] }),
]

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

export function mockApi(opts: { exhibits?: Exhibit[]; litRooms?: RoomId[] } = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    if (method === 'GET' && url === '/api/exhibits') return json({ rooms, exhibits: opts.exhibits ?? exhibits })
    if (method === 'GET' && url === '/api/state') return json({ litRooms: opts.litRooms ?? [] })
    if (method === 'POST' && url === '/api/exhibits') {
      const draft = JSON.parse(String(init?.body))
      return json({ ...draft, id: 'nouveau', addedBy: 'docagent' }, 201)
    }
    const light = /^\/api\/rooms\/(\w+)\/light$/.exec(url)
    if (method === 'POST' && light) return json({ litRooms: [light[1]] })
    return json({ error: 'not found' }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
