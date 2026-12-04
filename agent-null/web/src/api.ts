import type { Result, Telemetry, Turn } from './types'

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** Groq's free tier answers 429 (our 503) when busy: queue politely twice before showing an error. */
export async function interrogate(history: Turn[], answer?: string, telemetry: Telemetry[] = [], onQueue?: (attempt: number) => void): Promise<Result> {
  // Each question carries its trap back, and each answer its Sapling score, so nothing is computed twice.
  const messages: { role: string; content: string; trap?: unknown }[] = history.map(turn =>
    turn.role === 'visitor' ? { role: 'user', content: turn.content, ...(turn.ai_score !== undefined ? { ai_score: turn.ai_score } : {}) } : { role: 'assistant', content: turn.content, ...(turn.trap ? { trap: turn.trap } : {}) })
  if (answer !== undefined) messages.push({ role: 'user', content: answer })
  const body = JSON.stringify({ messages, telemetry })
  for (let attempt = 0; ; attempt++) {
    const response = await fetch('/api/guard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
    if (response.ok) return response.json()
    if (response.status === 503 && attempt < 2) { onQueue?.(attempt + 1); await wait(7000 * (attempt + 1)); continue }
    const detail = await response.json().catch(() => ({}))
    throw new Error(detail.detail || 'La connexion au poste de garde a échoué.')
  }
}
