// POST /api/guard (TEAM.md): { messages } → { reply, done, verdict? } plus the guard's détails.
// Each question carries its trap back, and each answer its Sapling score, so nothing is computed twice.

export type Trap = Record<string, unknown>
export type Signal = { id: string; label: string; detail: string; weight: number }
export type Telemetry = { ms: number; typed: number; pasted: number; deleted: number }
export type Turn = {
  role: 'guard' | 'visitor'
  content: string
  reaction?: string | null
  question?: string | null
  trap?: Trap | null
  ai_score?: number
}

export interface Verdict {
  label: 'humain' | 'IA' | 'indécis'
  confidence: number
  reasons: string[]
  doubt: string
}

export interface GuardResult {
  reply: string
  done: boolean
  verdict?: Verdict
  reaction: string | null
  question: string | null
  tactic: string | null
  trap: Trap | null
  round: number
  total_rounds: number
  /** Sapling: length-weighted average of the per-answer AI probabilities, in %. */
  suspicion: number
  scores: number[]
  low_confidence: boolean
  signals: Signal[]
  punchline: string | null
  uncertainty: string
  against: Signal[]
  in_favour: Signal[]
}

export class GuardError extends Error {}

const FALLBACK = 'Le gardien ne répond pas. Réessaie dans un instant.'
export const RETRY_DELAYS_MS = [7000, 14000]
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Groq's free tier is often busy: on a 503 marked `retry`, queue politely twice before failing. */
export async function interrogate(
  history: Turn[],
  telemetry: Telemetry[] = [],
  onQueue?: (attempt: number) => void,
): Promise<GuardResult> {
  const messages = history.map((turn) =>
    turn.role === 'visitor'
      ? { role: 'user', content: turn.content, ...(turn.ai_score !== undefined ? { ai_score: turn.ai_score } : {}) }
      : { role: 'assistant', content: turn.content, ...(turn.trap ? { trap: turn.trap } : {}) },
  )
  const body = JSON.stringify({ messages, telemetry })
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await fetch('/api/guard', { method: 'POST', headers: { 'content-type': 'application/json' }, body })
    } catch {
      throw new GuardError(FALLBACK)
    }
    const data = (await res.json().catch(() => null)) as (Partial<GuardResult> & { error?: string; retry?: boolean }) | null
    if (res.ok && data && typeof data.reply === 'string') return data as GuardResult
    const delay = RETRY_DELAYS_MS[attempt]
    if (res.status === 503 && data?.retry && delay !== undefined) {
      onQueue?.(attempt + 1)
      await wait(delay)
      continue
    }
    throw new GuardError(data?.error ?? FALLBACK)
  }
}
