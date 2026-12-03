import { terminalResponse } from './terminal/handler.ts'

const json = (body: unknown, status = 200) => Response.json(body, { status })

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === 'GET' && url.pathname === '/api/health') {
      return json({ ok: true })
    }
    const terminal = await terminalResponse(request, env)
    if (terminal) return terminal
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
