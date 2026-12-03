export function fakeAssets(): Fetcher & { urls: string[] } {
  const urls: string[] = []
  return {
    urls,
    fetch: async (input: RequestInfo | URL) => {
      urls.push(input instanceof Request ? input.url : String(input))
      return new Response('<!doctype html><title>Musée 2046</title>', {
        headers: { 'content-type': 'text/html' },
      })
    },
    connect: () => {
      throw new Error('not used')
    },
  } as unknown as Fetcher & { urls: string[] }
}

export function fakeEnv(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: fakeAssets(),
    MUSEUM_KV: {} as KVNamespace,
    GROQ_MODEL: 'openai/gpt-oss-120b',
    GROQ_API_KEY: '',
    ...overrides,
  } as Env
}
