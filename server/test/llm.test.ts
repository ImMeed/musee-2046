import { expect, test } from 'vitest'
import { complete, LLMBusy } from '../src/llm.ts'

const reply = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status })

test('posts an OpenAI-style request with the system message first', async () => {
  let seen: { url: string; init: RequestInit } | undefined
  const fetcher = (async (url: string, init: RequestInit) => {
    seen = { url, init }
    return reply(200, { choices: [{ message: { content: 'Bonjour' } }] })
  }) as unknown as typeof fetch
  const out = await complete('Tu es un gardien.', [{ role: 'user', content: 'Salut' }], {
    apiKey: 'k',
    model: 'm',
    fetcher,
  })
  expect(out).toBe('Bonjour')
  expect(seen!.url).toBe('https://api.groq.com/openai/v1/chat/completions')
  expect((seen!.init.headers as Record<string, string>).authorization).toBe('Bearer k')
  expect(JSON.parse(seen!.init.body as string)).toEqual({
    model: 'm',
    messages: [
      { role: 'system', content: 'Tu es un gardien.' },
      { role: 'user', content: 'Salut' },
    ],
    max_tokens: 600,
  })
})

test('429 becomes LLMBusy, other failures carry the status', async () => {
  const opts = (status: number) => ({
    apiKey: 'k',
    model: 'm',
    fetcher: (async () => reply(status)) as unknown as typeof fetch,
  })
  await expect(complete('s', [], opts(429))).rejects.toBeInstanceOf(LLMBusy)
  await expect(complete('s', [], opts(500))).rejects.toThrow('500')
})

test('missing key fails before any request', async () => {
  const fetcher = (async () => {
    throw new Error('should not be called')
  }) as unknown as typeof fetch
  await expect(complete('s', [], { apiKey: '', model: 'm', fetcher })).rejects.toThrow(
    'GROQ_API_KEY not set',
  )
})
