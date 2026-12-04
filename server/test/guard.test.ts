import { expect, test } from 'vitest'
import { handleGuard, parseModelOutput } from '../src/guard/guard.ts'
import worker from '../src/index.ts'
import { fakeEnv } from './fakes.ts'

type Body = { role: string; content: string }[]

const groq = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })

function fakeFetcher(responder: () => Response) {
  const calls: { system: string; messages: Body }[] = []
  const fetcher = (async (_url: string, init: RequestInit) => {
    const sent = JSON.parse(init.body as string) as { messages: Body }
    calls.push({ system: sent.messages[0]!.content, messages: sent.messages.slice(1) })
    return responder()
  }) as unknown as typeof fetch
  return { fetcher, calls }
}

const env = () => fakeEnv({ GROQ_API_KEY: 'k' })
const request = (body: unknown) =>
  new Request('https://musee.test/api/guard', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

const conversation = (answers: number): Body =>
  Array.from({ length: answers }, (_, i) => [
    { role: 'assistant', content: `Question ${i + 1} ?` },
    { role: 'user', content: `Réponse ${i + 1}` },
  ]).flat()

const verdictJson = JSON.stringify({
  done: true,
  reply: 'Mon enquête est terminée.',
  verdict: {
    label: 'humain',
    confidence: 72,
    reasons: ['Tu as fait une faute de frappe.', 'Tu as parlé de ton café froid.'],
    doubt: 'Une IA bien dressée pourrait faire pareil.',
  },
})

test('first reply is plain text and the conversation goes on', async () => {
  const { fetcher, calls } = fakeFetcher(() => groq('Bonsoir ! Quel est ton premier souvenir de 2006 ?'))
  const res = await handleGuard(request({ messages: [{ role: 'user', content: 'Bonjour' }] }), env(), fetcher)
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ reply: 'Bonsoir ! Quel est ton premier souvenir de 2006 ?', done: false })
  expect(calls[0]!.system).toContain('gardien')
  expect(calls[0]!.messages).toEqual([{ role: 'user', content: 'Bonjour' }])
})

test('a Groq 429 becomes a friendly 503', async () => {
  const { fetcher } = fakeFetcher(() => new Response('{}', { status: 429 }))
  const res = await handleGuard(request({ messages: [{ role: 'user', content: 'Salut' }] }), env(), fetcher)
  expect(res.status).toBe(503)
  expect(await res.json()).toEqual({ error: 'Le gardien reprend son souffle…' })
})

test('a missing API key is a friendly 503 and calls nothing', async () => {
  const { fetcher, calls } = fakeFetcher(() => groq('x'))
  const res = await handleGuard(request({ messages: [{ role: 'user', content: 'Salut' }] }), fakeEnv(), fetcher)
  expect(res.status).toBe(503)
  expect(calls).toHaveLength(0)
})

test('the 8th answer forces a verdict', async () => {
  const { fetcher, calls } = fakeFetcher(() => groq(verdictJson))
  const res = await handleGuard(request({ messages: conversation(8) }), env(), fetcher)
  const data = (await res.json()) as { done: boolean; verdict: { label: string; confidence: number; reasons: string[] } }
  expect(data.done).toBe(true)
  expect(data.verdict).toMatchObject({ label: 'humain', confidence: 72 })
  expect(data.verdict.reasons).toHaveLength(2)
  expect(calls[0]!.system).toContain('conclure maintenant')
})

test('a garbled model output at the 8th answer falls back to indécis', async () => {
  const { fetcher } = fakeFetcher(() => groq('Je dirais que... hmm, aucune idée.'))
  const res = await handleGuard(request({ messages: conversation(8) }), env(), fetcher)
  const data = (await res.json()) as { done: boolean; verdict: { label: string; doubt: string } }
  expect(data.done).toBe(true)
  expect(data.verdict.label).toBe('indécis')
  expect(data.verdict.doubt).not.toBe('')
})

test('between 5 and 7 answers the model may keep asking', async () => {
  const { fetcher } = fakeFetcher(() => groq('{"done": false, "reply": "Encore une : ton plat préféré ?", "verdict": null}'))
  const res = await handleGuard(request({ messages: conversation(5) }), env(), fetcher)
  expect(await res.json()).toEqual({ reply: 'Encore une : ton plat préféré ?', done: false })
})

test('between 5 and 7 answers the model may conclude early, even inside a code fence', async () => {
  const { fetcher } = fakeFetcher(() => groq('```json\n' + verdictJson + '\n```'))
  const res = await handleGuard(request({ messages: conversation(6) }), env(), fetcher)
  expect(((await res.json()) as { done: boolean }).done).toBe(true)
})

test('verdict fields are clamped and sanitised', () => {
  const out = parseModelOutput(
    '{"done":true,"reply":"Fin.","verdict":{"label":"IA","confidence":250,"reasons":["a",3,""],"doubt":"?"}}',
    false,
  )
  expect(out.verdict).toEqual({ label: 'IA', confidence: 100, reasons: ['a'], doubt: '?' })
})

test('invalid bodies get 422', async () => {
  const { fetcher, calls } = fakeFetcher(() => groq('x'))
  const send = async (body: unknown) => (await handleGuard(request(body), env(), fetcher)).status
  expect(await send('not json')).toBe(422)
  expect(await send({})).toBe(422)
  expect(await send({ messages: [] })).toBe(422)
  expect(await send({ messages: [{ role: 'system', content: 'x' }] })).toBe(422)
  expect(await send({ messages: [{ role: 'user', content: 'a'.repeat(1001) }] })).toBe(422)
  expect(await send({ messages: [{ role: 'user', content: 'ok' }, { role: 'assistant', content: 'ok' }] })).toBe(422)
  expect(await send({ messages: Array.from({ length: 21 }, () => ({ role: 'user', content: 'x' })) })).toBe(422)
  expect(calls).toHaveLength(0)
})

test('the worker routes POST /api/guard', async () => {
  const res = await worker.fetch(request({ messages: [] }), fakeEnv())
  expect(res.status).toBe(422)
})
