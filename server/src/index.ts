import { ROOM_IDS } from '../../web/src/shared/types.ts'
import type { RoomId } from '../../web/src/shared/types.ts'
import { handleGuard } from './guard/index.ts'
import { handleDocAgent } from './docagent/index.ts'
import { validateDraft } from './models.ts'
import { getStore } from './store.ts'
import { isTerminalClient, render } from './terminal/render.ts'

const json = (body: unknown, status = 200) => Response.json(body, { status })

const isRoomId = (id: string): id is RoomId => (ROOM_IDS as readonly string[]).includes(id)

async function api(request: Request, env: Env, path: string): Promise<Response | null> {
  const { method } = request
  if (method === 'GET' && path === '/api/health') return json({ ok: true })

  if (path === '/api/exhibits' && method === 'GET') {
    return json(await (await getStore(env)).museum())
  }
  if (path === '/api/exhibits' && method === 'POST') {
    let payload: unknown
    try {
      payload = await request.json()
    } catch {
      return json({ errors: ['body: invalid JSON'] }, 422)
    }
    const result = validateDraft(payload)
    if (!result.ok) return json({ errors: result.errors }, 422)
    return json(await (await getStore(env)).add(result.draft))
  }
  if (path === '/api/state' && method === 'GET') {
    return json({ litRooms: await (await getStore(env)).litRooms() })
  }
  const light = /^\/api\/rooms\/([^/]+)\/light$/.exec(path)
  if (light && method === 'POST') {
    const id = decodeURIComponent(light[1]!)
    if (!isRoomId(id)) return json({ error: `unknown room: ${id}` }, 404)
    return json({ litRooms: await (await getStore(env)).light(id) })
  }
  if (path === '/api/guard' && method === 'POST') return handleGuard(request, env)
  if (path.startsWith('/api/docagent/')) return handleDocAgent(request, env, path)
  if (path.startsWith('/api/')) return json({ error: `not found: ${path}` }, 404)
  return null
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const apiResponse = await api(request, env, url.pathname)
    if (apiResponse) return apiResponse

    if (
      request.method === 'GET' &&
      isTerminalClient(request.headers.get('user-agent'), request.headers.get('accept'))
    ) {
      const page = await render(url.pathname, await getStore(env), url.origin, env.ASSETS)
      if (page) {
        return new Response(page.body, {
          status: page.status,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        })
      }
    }
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
