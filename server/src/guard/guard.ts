// Role D: "To IA or not to BE". Agent NULL questions the visitor; Sapling scores each answer.
// Contract (TEAM.md): POST /api/guard { messages } → { reply, done, verdict? }.
// The panel also echoes, per message, `trap` (assistant) and `ai_score` (user), plus `telemetry`.
import { investigate, totalRounds } from './engine.ts'
import { GuardUnavailable, InvalidInput, validateRequest } from './types.ts'
import type { GuardEnv } from './types.ts'

export { AI_AT, HUMAN_AT } from './engine.ts'
export type { GuardResult, Verdict } from './types.ts'

const MAX_BODY = 70_000
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export async function handleGuard(request: Request, env: Env, fetcher: typeof fetch = fetch): Promise<Response> {
  const settings = env as Env & GuardEnv
  try {
    const text = await request.text()
    if (text.length > MAX_BODY) throw new InvalidInput('body: too large')
    let payload: unknown
    try {
      payload = JSON.parse(text)
    } catch {
      throw new InvalidInput('body: invalid JSON')
    }
    const { messages, telemetry, traps, scores } = validateRequest(payload, totalRounds(settings))
    if (!settings.GROQ_API_KEY) return json({ error: 'Le gardien est parti sans ses clés : réessaie plus tard.' }, 503)
    return json(await investigate(messages, settings, telemetry, traps, scores, fetcher))
  } catch (error) {
    if (error instanceof InvalidInput) return json({ errors: [error.message] }, 422)
    if (error instanceof GuardUnavailable) {
      if (!error.busy) console.error('guard:', error.message)
      return json({ error: error.message, ...(error.busy ? { retry: true } : {}) }, 503)
    }
    console.error('guard: unexpected failure', error)
    return json({ error: 'Le gardien a perdu le fil, réessaie dans un instant.' }, 502)
  }
}
