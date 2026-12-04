import { afterEach, expect, test, vi } from 'vitest'
import worker from '../src/index.ts'
import { handleDocAgent } from '../src/docagent/index.ts'
import { fakeEnv } from './fakes.ts'

const SOURCE = 'https://example.org/telescope'
const goodDraft = {
  title: 'Le télescope Euclid',
  year: 2023,
  room: 'espace',
  kind: 'real',
  summary: 'Euclid cartographie le cosmos sombre.',
  body: 'Premier paragraphe.\n\nSecond paragraphe.',
  sources: [SOURCE],
}
const review = { keyPoints: ['Euclid observe le cosmos.'], contradictions: [] as string[] }

const llmReply = (content: unknown, status = 200) =>
  new Response(
    JSON.stringify({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] }),
    { status },
  )

function fakeLlm(...replies: (Response | string | object)[]) {
  const bodies: { messages: { role: string; content: string }[] }[] = []
  const queue = [...replies]
  const fetcher = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(init.body as string))
    const next = queue.shift()
    if (next === undefined) throw new Error('unexpected extra LLM call')
    return next instanceof Response ? next : llmReply(next)
  }) as unknown as typeof fetch
  return { fetcher, bodies }
}

const env = () => fakeEnv({ GROQ_API_KEY: 'k' })
const req = (body: unknown, method = 'POST') =>
  new Request('https://musee.test/api/docagent/review', {
    method,
    body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  })
const run = (body: unknown, fetcher: typeof fetch, e: Env = env()) =>
  handleDocAgent(req(body), e, '/api/docagent/review', { fetcher })

afterEach(() => vi.unstubAllGlobals())

test('happy path: extracts a draft, runs two LLM calls and a summary', async () => {
  const { fetcher, bodies } = fakeLlm(goodDraft, review)
  const res = await run({ text: `Euclid est parti. ${SOURCE}` }, fetcher)
  const data = (await res.json()) as { draft: typeof goodDraft; issues: unknown[]; summary: string }
  expect(res.status).toBe(200)
  expect(data.draft).toEqual(goodDraft)
  expect(data.issues).toEqual([])
  expect(data.summary).toContain('Le télescope Euclid')
  expect(data.summary).toContain('Euclid observe le cosmos.')
  expect(bodies).toHaveLength(2)
})

test('instruction on a given draft is sent with that draft', async () => {
  const { fetcher, bodies } = fakeLlm({ ...goodDraft, title: 'Euclid' }, review)
  const res = await run({ text: '', instruction: 'Raccourcis le titre', draft: goodDraft }, fetcher)
  expect(res.status).toBe(200)
  expect(bodies[0]!.messages[1]!.content).toContain('Raccourcis le titre')
  expect(bodies[0]!.messages[1]!.content).toContain('Le télescope Euclid')
})

test('model output that is not JSON becomes 502', async () => {
  const { fetcher } = fakeLlm('Désolé, je ne peux pas.')
  const res = await run({ text: 'Un texte.' }, fetcher)
  expect(res.status).toBe(502)
  expect(((await res.json()) as { error: string }).error).toMatch(/illisible/)
})

test('a 429 from the LLM becomes a friendly 503', async () => {
  const { fetcher } = fakeLlm(new Response('{}', { status: 429 }))
  const res = await run({ text: 'Un texte.' }, fetcher)
  expect(res.status).toBe(503)
  expect(((await res.json()) as { error: string }).error).toMatch(/sollicité/)
})

test('missing API key is a 503 without calling the LLM', async () => {
  const { fetcher, bodies } = fakeLlm()
  const res = await run({ text: 'Un texte.' }, fetcher, fakeEnv())
  expect(res.status).toBe(503)
  expect(bodies).toHaveLength(0)
})

test('duplicate title is flagged as an error', async () => {
  const { fetcher } = fakeLlm({ ...goodDraft, title: 'Le mariage pour tous en France', room: 'societe' }, review)
  const res = await run({ text: `Texte. ${SOURCE}` }, fetcher)
  const { issues } = (await res.json()) as { issues: { level: string; message: string }[] }
  expect(issues).toContainEqual(expect.objectContaining({ level: 'error', message: expect.stringContaining('existe déjà') }))
})

test('near-duplicate title is flagged as a warning', async () => {
  const { fetcher } = fakeLlm({ ...goodDraft, title: 'Vaccins à ARNm contre la Covid-19', room: 'sante' }, review)
  const res = await run({ text: `Texte. ${SOURCE}` }, fetcher)
  const { issues } = (await res.json()) as { issues: { level: string; message: string }[] }
  expect(issues).toContainEqual(expect.objectContaining({ level: 'warning', message: expect.stringContaining('doublon') }))
})

test('year out of range is flagged as an error', async () => {
  const { fetcher } = fakeLlm({ ...goodDraft, year: 2050, kind: 'imagined' }, review)
  const res = await run({ text: 'Texte.' }, fetcher)
  const { issues } = (await res.json()) as { issues: { level: string; message: string }[] }
  expect(issues).toContainEqual(expect.objectContaining({ level: 'error', message: expect.stringContaining('2006–2046') }))
})

test('real exhibit without source is an error and invented URLs are dropped', async () => {
  const { fetcher } = fakeLlm({ ...goodDraft, sources: ['https://invented.example/x'] }, review)
  const res = await run({ text: 'Texte sans lien.' }, fetcher)
  const data = (await res.json()) as { draft: { sources: string[] }; issues: { level: string; message: string }[] }
  expect(data.draft.sources).toEqual([])
  expect(data.issues).toContainEqual(expect.objectContaining({ level: 'error', message: expect.stringContaining('Aucune source') }))
  expect(data.issues.some((i) => i.level === 'warning' && i.message.includes('retirées'))).toBe(true)
})

test('LLM contradiction note is a warning; a failing second call degrades gracefully', async () => {
  const first = fakeLlm(goodDraft, { keyPoints: [], contradictions: ['Date différente de James-Webb.'] })
  const a = await run({ text: `Texte. ${SOURCE}` }, first.fetcher)
  expect(((await a.json()) as { issues: { message: string }[] }).issues[0]!.message).toContain('Contradiction possible')

  const second = fakeLlm(goodDraft, new Response('{}', { status: 429 }))
  const b = await run({ text: `Texte. ${SOURCE}` }, second.fetcher)
  const data = (await b.json()) as { issues: { level: string }[] }
  expect(b.status).toBe(200)
  expect(data.issues.map((i) => i.level)).toEqual(['warning'])
})

test('rejects bad requests', async () => {
  const { fetcher } = fakeLlm()
  expect((await run('{nope', fetcher)).status).toBe(422)
  expect((await run({ text: '   ' }, fetcher)).status).toBe(422)
  expect((await run({ text: 'x'.repeat(12001) }, fetcher)).status).toBe(422)
  const get = await handleDocAgent(req(null, 'GET'), env(), '/api/docagent/review', { fetcher })
  expect(get.status).toBe(405)
})

test('is routed by the worker', async () => {
  const { fetcher } = fakeLlm(goodDraft, review)
  vi.stubGlobal('fetch', fetcher)
  const res = await worker.fetch(req({ text: `Texte. ${SOURCE}` }), env())
  expect(res.status).toBe(200)
  expect(((await res.json()) as { draft: { title: string } }).draft.title).toBe('Le télescope Euclid')
})
