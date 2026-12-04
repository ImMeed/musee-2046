import {
  MAX_INSTRUCTION,
  MAX_TEXT,
  type ReviewRequest,
} from '../../../web/src/defis/docagent/types.ts'
import { LLMBusy } from '../llm.ts'
import { getStore } from '../store.ts'
import { coerceDraft, ReviewError, runReview } from './agent.ts'

const json = (body: unknown, status = 200) => Response.json(body, { status })

type Parsed = { ok: true; value: ReviewRequest } | { ok: false; error: string }

function parseRequest(body: unknown): Parsed {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Corps de requête invalide : objet JSON attendu.' }
  }
  const { text, instruction, draft } = body as Record<string, unknown>
  if (text !== undefined && typeof text !== 'string') return { ok: false, error: 'Le champ « text » doit être une chaîne.' }
  if (instruction !== undefined && typeof instruction !== 'string') {
    return { ok: false, error: 'Le champ « instruction » doit être une chaîne.' }
  }
  const t = text ?? ''
  if (t.length > MAX_TEXT) return { ok: false, error: `Texte trop long (${MAX_TEXT} caractères maximum).` }
  if ((instruction ?? '').length > MAX_INSTRUCTION) {
    return { ok: false, error: `Consigne trop longue (${MAX_INSTRUCTION} caractères maximum).` }
  }
  const value: ReviewRequest = { text: t }
  if (instruction?.trim()) value.instruction = instruction.trim()
  if (draft !== undefined) {
    if (typeof draft !== 'object' || draft === null || Array.isArray(draft)) {
      return { ok: false, error: 'Le champ « draft » doit être un objet.' }
    }
    const sources = (draft as { sources?: unknown }).sources
    const own = new Set(Array.isArray(sources) ? sources.filter((u) => typeof u === 'string') : [])
    value.draft = coerceDraft(draft as Record<string, unknown>, own).draft
  } else if (t.trim() === '') {
    return { ok: false, error: 'Collez ou importez un texte à analyser.' }
  }
  return { ok: true, value }
}

export async function handleDocAgent(
  request: Request,
  env: Env,
  path: string,
  deps: { fetcher?: typeof fetch } = {},
): Promise<Response> {
  if (path !== '/api/docagent/review') return json({ error: `not found: ${path}` }, 404)
  if (request.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Corps de requête invalide : JSON attendu.' }, 422)
  }
  const parsed = parseRequest(body)
  if (!parsed.ok) return json({ error: parsed.error }, 422)

  if (!env.GROQ_API_KEY) {
    return json({ error: "Le conservateur est indisponible : la clé de l'assistant n'est pas configurée." }, 503)
  }
  try {
    const { exhibits } = await (await getStore(env)).museum()
    const result = await runReview(parsed.value, {
      apiKey: env.GROQ_API_KEY,
      model: env.GROQ_MODEL,
      fetcher: deps.fetcher,
      exhibits,
    })
    return json(result)
  } catch (err) {
    if (err instanceof LLMBusy) {
      return json({ error: "Le conservateur est très sollicité en ce moment. Réessayez dans une minute." }, 503)
    }
    if (err instanceof ReviewError) return json({ error: err.message }, err.status)
    return json({ error: "L'assistant n'a pas pu répondre. Réessayez dans un instant." }, 502)
  }
}
