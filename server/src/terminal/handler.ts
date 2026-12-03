import { renderError, renderExhibit, renderHome, renderRoom, renderRooms } from './render.ts'
import type { Catalog } from './render.ts'

export function wantsTerminal(request: Request): boolean {
  const accept = request.headers.get('accept') ?? ''
  const agent = request.headers.get('user-agent') ?? ''
  return accept.includes('text/plain') || (/\bcurl\//i.test(agent) && !accept.includes('text/html'))
}

const plain = (body: string, status = 200): Response => new Response(body, {
  status,
  headers: { 'content-type': 'text/plain; charset=utf-8' },
})

async function loadCatalog(request: Request, env: Env): Promise<Catalog | null> {
  const asset = await env.ASSETS.fetch(new Request(new URL('/data/exhibits.json', request.url)))
  if (!asset.ok) return null
  const data: unknown = await asset.json()
  if (!data || typeof data !== 'object' || !('rooms' in data) || !('exhibits' in data)) return null
  const catalog = data as Catalog
  return Array.isArray(catalog.rooms) && Array.isArray(catalog.exhibits) ? catalog : null
}

export async function terminalResponse(request: Request, env: Env): Promise<Response | null> {
  if (request.method !== 'GET' || !wantsTerminal(request)) return null
  const url = new URL(request.url)
  const origin = url.origin
  if (url.pathname === '/') return plain(renderHome(origin))
  if (url.pathname.startsWith('/api/') || url.pathname === '/data/exhibits.json') return null

  if (!['/salles', '/salle/', '/expo/'].some((path) => url.pathname === path || url.pathname.startsWith(path))) {
    return plain(renderError(origin, 'Cette adresse ne correspond à aucune salle ou œuvre.'), 404)
  }
  try {
    const catalog = await loadCatalog(request, env)
    if (!catalog) return plain(renderError(origin, 'Le catalogue est temporairement indisponible.'), 503)
    if (url.pathname === '/salles') return plain(renderRooms(origin, catalog))
    const segments = url.pathname.split('/').filter(Boolean)
    if (segments.length !== 2) return plain(renderError(origin, 'Adresse inconnue.'), 404)
    const id = decodeURIComponent(segments[1])
    const output = segments[0] === 'salle'
      ? renderRoom(origin, catalog, id)
      : segments[0] === 'expo' ? renderExhibit(origin, catalog, id) : null
    return output ? plain(output) : plain(renderError(origin, 'Salle ou œuvre introuvable.'), 404)
  } catch {
    return plain(renderError(origin, 'Le catalogue est temporairement indisponible.'), 503)
  }
}
