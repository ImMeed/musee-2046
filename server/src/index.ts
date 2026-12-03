const json = (body: unknown, status = 200) => Response.json(body, { status })

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === 'GET' && url.pathname === '/api/health') {
      return json({ ok: true })
    }
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
