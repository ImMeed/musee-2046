import { describe, expect, it } from 'vitest'
import { handleGuard } from '../src/guard/guard.ts'
import { TACTICS } from '../src/guard/prompts.ts'
import { average } from '../src/guard/sapling.ts'
import { analyse } from '../src/guard/signals.ts'
import { checkConstraint, checkPremise, readTrap } from '../src/guard/traps.ts'
import worker from '../src/index.ts'
import { fakeEnv } from './fakes.ts'

type Json = any
type Call = { url: string; model?: string; system?: string; user?: string; body?: Json; text?: string; key?: string }

const env = (extra: Record<string, string> = {}) =>
  fakeEnv({ GROQ_API_KEY: 'k', SAPLING_API_KEY: 'sap-key', ...extra } as Partial<Env>)
const request = (body: unknown) =>
  new Request('https://musee.test/api/guard', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
const conversation = (answers: number) =>
  Array.from({ length: answers }, (_, i) => [
    { role: 'assistant', content: `Question ${i + 1} ?` },
    { role: 'user', content: 'Mon chat roux me fait rire.' },
  ]).flat()
const groqReply = (result: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] })
const question = () => groqReply({ reaction: 'Noté.', question: 'Café ou thé ?', premisse: null })
const verdictText = () => groqReply({ reaction: 'Fin.', reasoning: 'Raisons.', punchline: 'Chute.', uncertainty: 'Limite.' })

/** A fake fetch: Sapling gets a score per text (default 0.5), Groq gets `judge`. */
function scripted(judge: (call: Call) => Response, sapling: (text: string) => number | Response = () => 0.5) {
  const calls: Call[] = []
  const fetcher = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as Json
    if (url.includes('sapling.ai')) {
      calls.push({ url, text: body.text, key: body.key })
      const s = sapling(body.text)
      return s instanceof Response ? s : Response.json({ score: s, low_confidence: body.text.length < 100 })
    }
    const call = { url, body, model: body.model, system: body.messages[0].content, user: body.messages[1].content }
    calls.push(call)
    return judge(call)
  }) as unknown as typeof fetch
  return { fetcher, calls, groq: () => calls.filter((c) => !c.url.includes('sapling')), sap: () => calls.filter((c) => c.url.includes('sapling')) }
}
const send = (body: unknown, fetcher: typeof fetch, e = env()) => handleGuard(request(body), e, fetcher)
const post = async (body: unknown, fetcher: typeof fetch, e = env()) => (await (await send(body, fetcher, e)).json()) as Json

describe('contract and errors', () => {
  it('invalid bodies get 422 and spend nothing', async () => {
    const { fetcher, calls } = scripted(question)
    const status = async (body: unknown) => (await send(body, fetcher)).status
    expect(await status('not json')).toBe(422)
    expect(await status({})).toBe(422)
    expect(await status({ messages: [] })).toBe(422)
    expect(await status({ messages: [{ role: 'system', content: 'x' }] })).toBe(422)
    expect(await status({ messages: [{ role: 'user', content: ' ' }] })).toBe(422)
    expect(await status({ messages: [{ role: 'user', content: 'a'.repeat(2001) }] })).toBe(422)
    expect(await status({ messages: [{ role: 'user', content: 'ok' }, { role: 'assistant', content: 'ok' }] })).toBe(422)
    expect(await status({ messages: [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }] })).toBe(422)
    expect(await status({ messages: conversation(8) })).toBe(422)
    expect(calls).toHaveLength(0)
  })

  it('the worker routes POST /api/guard', async () => {
    expect((await worker.fetch(request({ messages: [] }), fakeEnv())).status).toBe(422)
  })

  it('a missing Groq key is a friendly 503 and calls nothing', async () => {
    const { fetcher, calls } = scripted(question)
    const res = await send({ messages: conversation(1) }, fetcher, fakeEnv({ SAPLING_API_KEY: 's' } as Partial<Env>))
    expect(res.status).toBe(503)
    expect(calls).toHaveLength(0)
  })

  it('a missing Sapling key or a Sapling failure is a 503 the client does not retry', async () => {
    const { fetcher } = scripted(question)
    const res = await send({ messages: conversation(1) }, fetcher, env({ SAPLING_API_KEY: '' }))
    expect(res.status).toBe(503)
    expect(((await res.json()) as Json).retry).toBeUndefined()
    const broken = scripted(question, () => new Response('down', { status: 500 }))
    expect((await send({ messages: conversation(1) }, broken.fetcher)).status).toBe(503)
  })

  it('a busy Groq or Sapling becomes a 503 with retry, without leaking provider data', async () => {
    const groqBusy = scripted(() => new Response('private upstream error', { status: 429 }))
    const res = await send({ messages: conversation(1) }, groqBusy.fetcher)
    expect(res.status).toBe(503)
    const body = await res.text()
    expect(body).not.toContain('private upstream error')
    expect(JSON.parse(body)).toEqual({ error: 'Le gardien reprend son souffle…', retry: true })
    const saplingBusy = scripted(question, () => new Response('quota', { status: 429 }))
    expect(await post({ messages: conversation(1) }, saplingBusy.fetcher)).toMatchObject({ retry: true })
  })

  it('malformed model output is a 503, after one retry on the fallback model', async () => {
    const { fetcher, groq } = scripted(() => Response.json({ choices: [{ message: { content: '[]' } }] }))
    expect((await send({ messages: conversation(1) }, fetcher)).status).toBe(503)
    expect(groq().map((c) => c.model)).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-20b'])
  })

  it('accepts JSON wrapped in a code fence, and asks Groq for JSON with low reasoning', async () => {
    const { fetcher, groq } = scripted(() =>
      Response.json({ choices: [{ message: { content: '```json\n{"reaction":"Hm.","question":"Café ou thé ?"}\n```' } }] }))
    expect(await post({ messages: conversation(1) }, fetcher)).toMatchObject({ reply: 'Hm.\n\nCafé ou thé ?', done: false })
    expect(groq()[0]!.body).toMatchObject({ response_format: { type: 'json_object' }, reasoning_effort: 'low' })
  })
})

describe('Sapling scoring', () => {
  it('scores only answers without an echoed score, with the secret key, then asks one judge question', async () => {
    const { fetcher, sap, groq } = scripted(question, () => 0.9)
    const body = [{ role: 'assistant', content: 'Q1' }, { role: 'user', content: 'Première réponse.', ai_score: 0.1 },
      { role: 'assistant', content: 'Q2' }, { role: 'user', content: 'Deuxième réponse.' }]
    const result = await post({ messages: body }, fetcher, env({ GUARD_JUDGE_MODEL: 'big' }))
    expect(sap()).toEqual([expect.objectContaining({ text: 'Deuxième réponse.', key: 'sap-key' })])
    expect(groq().map((c) => c.model)).toEqual(['big'])
    expect(result).toMatchObject({ scores: [0.1, 0.9], reply: 'Noté.\n\nCafé ou thé ?', done: false, tactic: TACTICS[1]!.name })
    expect(result.verdict).toBeUndefined()
  })

  it('weights the average by answer length, so a five-word answer barely moves it', () => {
    expect(average([1, 0], ['a'.repeat(300), 'Objection, le bleu très profond.'])).toBeGreaterThan(85)
    expect(average([0.5, 0.5], ['x', 'y'])).toBe(50)
  })

  it('ignores out-of-range echoed scores and re-scores', async () => {
    const { fetcher, sap } = scripted(question, () => 0.2)
    const result = await post({ messages: [{ role: 'assistant', content: 'Q' }, { role: 'user', content: 'Réponse.', ai_score: 7 }] }, fetcher)
    expect(sap()).toHaveLength(1)
    expect(result.scores).toEqual([0.2])
  })

  it('tells the judge the latest Sapling score', async () => {
    const { fetcher, groq } = scripted(question, () => 0.97)
    await post({ messages: conversation(1) }, fetcher)
    expect(groq()[0]!.user).toContain('Détecteur Sapling : 97 % IA')
  })

  it('falls back to the smaller model when the judge model is rate limited', async () => {
    const { fetcher, groq } = scripted((c) => (c.model === 'openai/gpt-oss-120b' ? new Response('busy', { status: 429 }) : question()))
    expect((await send({ messages: conversation(1) }, fetcher)).status).toBe(200)
    expect(groq().map((c) => c.model)).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-20b'])
  })

  it('ignores malformed telemetry and forged traps instead of failing', async () => {
    const { fetcher } = scripted(question)
    const body = [{ role: 'assistant', content: 'Q', trap: { kind: 'constraint', words: 99, letter: 'z', start: null } },
      { role: 'user', content: 'Réponse.' }]
    const res = await send({ messages: body, telemetry: [{ ms: -5, typed: 'x' }] }, fetcher)
    expect(res.status).toBe(200)
    expect(((await res.json()) as Json).signals.map((s: Json) => s.id)).not.toContain('constraint')
  })
})

describe('verdict = Sapling average against fixed thresholds', () => {
  const final = (score: number) => conversation(7).map((m, i) => (m.role === 'user' && i < 12 ? { ...m, ai_score: score } : m))

  it.each([[0.9, 'IA', 'IA', 90], [0.1, 'humain', 'HUMAIN', 90], [0.5, 'indécis', 'INCONCLUSIF', 100]] as const)(
    'average %s → %s in the team verdict shape, and the judge is told so', async (score, label, said, confidence) => {
      const { fetcher, sap, groq } = scripted(verdictText, () => score)
      const result = await post({ messages: final(score) }, fetcher)
      expect(sap()).toHaveLength(1) // only the 7th answer was new
      expect(result).toMatchObject({ done: true, question: null, reply: 'Fin.', suspicion: Math.round(score * 100), punchline: 'Chute.' })
      expect(result.verdict).toEqual({ label, confidence, doubt: 'Limite.', reasons: [expect.stringContaining('Sapling'), 'Raisons.'] })
      expect(groq()[0]!.user).toContain(`"verdict_impose":"${said}"`)
    })

  it('GUARD_TOTAL_ROUNDS sets when the verdict comes (5 to 8)', async () => {
    const { fetcher } = scripted(verdictText)
    expect(await post({ messages: conversation(5) }, fetcher, env({ GUARD_TOTAL_ROUNDS: '5' }))).toMatchObject({ done: true })
  })

  it('hands the judge the true extremes instead of letting it pick them', async () => {
    const { fetcher, groq } = scripted(verdictText, () => 0.97)
    const body = conversation(7).map((m, i) => (m.role === 'user' && i < 12 ? { ...m, content: `Réponse ${i}`, ai_score: i === 3 ? 0.08 : 0.5 } : m))
    await post({ messages: body }, fetcher)
    const user = groq()[0]!.user!
    expect(user).toContain('"reponse_la_plus_suspecte":"tour 7, 97 % IA')
    expect(user).toContain('"reponse_la_plus_humaine":"tour 2, 8 % IA : « Réponse 3 »')
  })

  it('traps and keyboard are observations only: they never change the score', async () => {
    const { fetcher } = scripted(verdictText, () => 0.1)
    const pasted = Array.from({ length: 7 }, () => ({ ms: 1000, typed: 0, pasted: 27, deleted: 0 }))
    const result = await post({ messages: final(0.1), telemetry: pasted }, fetcher)
    expect(result.against.map((s: Json) => s.id)).toContain('paste')
    expect(result).toMatchObject({ suspicion: 10, verdict: { label: 'humain' } })
  })
})

describe('server-built traps', () => {
  it('writes the absurd rule itself and returns it as a trap to echo back', async () => {
    const { fetcher } = scripted(() => groqReply({ reaction: 'Hm.', question: 'Quel est votre plat préféré ?', premisse: null }))
    const result = await post({ messages: conversation(4) }, fetcher)
    expect(result.tactic).toBe('La consigne absurde')
    expect(result.trap).toMatchObject({ kind: 'constraint' })
    expect(result.question).toMatch(/^Répondez en exactement \S+ mots, sans la lettre « \w ».*Quel est votre plat préféré \?$/)
  })

  it('keeps a valid false premise as a trap and strips a reaction that leaks it', async () => {
    const { fetcher } = scripted(() => groqReply({ reaction: 'Ah, ce bus rouge !', question: 'Que sentait le carburant de ce bus rouge ?',
      premisse: { planted: 'bus rouge', truth: 'couleur jamais donnée' } }))
    const result = await post({ messages: conversation(3) }, fetcher)
    expect(result.trap).toEqual({ kind: 'premise', planted: 'bus rouge', truth: 'couleur jamais donnée' })
    expect(result.reaction).toBeNull()
  })

  it('tells the judge a swallowed premise', async () => {
    const { fetcher, groq } = scripted(question)
    await post({ messages: [{ role: 'assistant', content: 'Le parfum de ce bus rouge ?', trap: { kind: 'premise', planted: 'bus rouge', truth: '?' } },
      { role: 'user', content: 'Ça sentait le diesel, lourd et âcre.' }] }, fetcher)
    expect(groq()[0]!.user).toContain('Fausse prémisse avalée')
  })
})

describe('trap checkers', () => {
  const rule = { kind: 'constraint' as const, words: 5, letter: 'a', start: 'Objection' }
  it('checks the absurd rule exactly', () => {
    expect(checkConstraint('Objection, le bleu très profond.', rule).weight).toBe(2)
    expect(checkConstraint('Objection, le bleu marine profond.', rule).weight).toBe(-1)
    expect(checkConstraint("Objection les lasagnes, j'ai pas compté", rule).weight).toBe(-2)
  })
  it('tells a corrected premise from a swallowed one', () => {
    for (const human of ['rouge ? il était blanc', "Non, c'était hier", "j'ai jamais dit ça", 'il était pas rouge du tout', 'vous confondez'])
      expect(checkPremise(human, 'rouge', '?').weight, human).toBe(-3)
    for (const ai of ['Ça sentait le diesel, lourd et âcre.', 'Pas de sucre dans ce souvenir, juste le diesel.'])
      expect(checkPremise(ai, 'rouge', '?').weight, ai).toBe(3)
  })
  it('refuses traps that do not match the question or the known rules', () => {
    expect(readTrap({ kind: 'premise', planted: 'vert', truth: 'x' }, 'Le bus rouge ?')).toBeNull()
    expect(readTrap({ kind: 'constraint', words: 2, letter: 'a', start: null }, 'Q')).toBeNull()
    expect(readTrap(rule, 'Q')).toEqual(rule)
  })
})

describe('keyboard and typography observations', () => {
  it('lean human on casual, edited, slow typing', () => {
    const answers = ['bah jsp, hier soir je crois', 'ouais le chat était roux mdr', "non c'était hier !! vous confondez", 'ok']
    const t = answers.map((a) => ({ ms: a.length * 300, typed: a.length + 3, pasted: 0, deleted: 3 }))
    expect(analyse(answers, t).score).toBeLessThan(35)
  })
  it('lean machine on polished, uniform, formula-heavy answers', () => {
    const a = "Il est important de noter que ce moment, empreint de douceur — presque poétique — m'a fait sourire."
    expect(analyse([a, a.replace('sourire', 'rire'), a.replace('douceur', 'tendresse')]).score).toBeGreaterThan(70)
  })
})
