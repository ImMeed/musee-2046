import type { KV } from '../src/store.ts'
import seed from '../../web/public/data/exhibits.json'

export class DictKV implements KV {
  readonly data = new Map<string, string>()
  async get(key: string) {
    return this.data.get(key) ?? null
  }
  async put(key: string, value: string) {
    this.data.set(key, value)
  }
}

export function fakeAssets(): Fetcher & { urls: string[] } {
  const urls: string[] = []
  return {
    urls,
    fetch: async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input)
      urls.push(url)
      if (new URL(url).pathname === '/data/exhibits.json') {
        return new Response(JSON.stringify(seed), {
          headers: { 'content-type': 'application/json' },
        })
      }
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
    MUSEUM_KV: new DictKV() as unknown as KVNamespace,
    GROQ_MODEL: 'openai/gpt-oss-120b',
    GROQ_API_KEY: '',
    ...overrides,
  } as Env
}
