import type { ChatMessage } from '../../../web/src/shared/types.ts'
import { readTrap } from './traps.ts'
import type { Trap } from './traps.ts'

export type GuardMessage = { role: 'user' | 'assistant'; content: string }

/** The Worker env, plus the guard's optional settings. Only GROQ_API_KEY and SAPLING_API_KEY are secrets. */
export type GuardEnv = Pick<Env, 'GROQ_API_KEY'> & {
  GROQ_MODEL: string
  SAPLING_API_KEY?: string
  /** Defaults to GROQ_MODEL. */
  GUARD_JUDGE_MODEL?: string
  /** Used once when the judge model is busy or answers junk. Defaults to openai/gpt-oss-20b. */
  GUARD_FALLBACK_MODEL?: string
  /** 5 to 8 answers before the verdict. Defaults to 7. */
  GUARD_TOTAL_ROUNDS?: string
}

/** Keyboard behaviour for one visitor answer, measured in the browser. */
export interface Telemetry { ms: number; typed: number; pasted: number; deleted: number }
/** A deterministic clue. weight > 0 points to a machine, < 0 to a human. */
export interface Signal { id: string; label: string; detail: string; weight: number }

/** The team contract (TEAM.md): same shape the hall and the 3D guard's mood use. */
export interface Verdict {
  label: 'humain' | 'IA' | 'indécis'
  confidence: number
  reasons: string[]
  doubt: string
}

/** `POST /api/guard` → `{ reply, done, verdict? }` plus the détails the panel shows. */
export interface GuardResult {
  reply: string; done: boolean; verdict?: Verdict
  reaction: string | null; question: string | null; tactic: string | null
  /** Echo it back on this question's assistant message so the next answer can be checked. */
  trap: Trap | null
  round: number; total_rounds: number
  /** Sapling: length-weighted average of the per-answer AI probabilities, in %. The score. */
  suspicion: number
  /** Sapling AI probability (0–1) of each answer, in order. Echo each back as that answer's ai_score. */
  scores: number[]
  /** Sapling flags short texts as low confidence: true for the latest answer. */
  low_confidence: boolean
  /** The guard's own observations (traps, keyboard, typography). Shown, never counted in the score. */
  signals: Signal[]
  punchline: string | null; uncertainty: string
  /** Final round: the guard's observations for and against (context only). */
  against: Signal[]; in_favour: Signal[]
}

export interface GuardRequest {
  messages: ChatMessage[]; telemetry: (Telemetry | null)[]; traps: (Trap | null)[]
  /** Sapling scores already computed for earlier answers (echoed by the client). */
  scores: (number | null)[]
}

export class InvalidInput extends Error {}
/** A dependency (Groq or Sapling) failed. `busy` means rate limited: the client may retry. */
export class GuardUnavailable extends Error {
  busy: boolean
  constructor(message: string, busy = false) {
    super(message)
    this.busy = busy
  }
}

export const MAX_CONTENT = 2000

function readTelemetry(value: unknown): Telemetry | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  const out: Partial<Telemetry> = {}
  for (const key of ['ms', 'typed', 'pasted', 'deleted'] as const) {
    const x = v[key]
    if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 1e8) return null
    out[key] = Math.round(x)
  }
  return out as Telemetry
}

export function validateRequest(body: unknown, total: number): GuardRequest {
  const raw = (body as { messages?: unknown } | null)?.messages
  if (!Array.isArray(raw) || raw.length === 0) throw new InvalidInput('messages: must be a non-empty array')
  const messages: ChatMessage[] = []
  const traps: (Trap | null)[] = []
  const scores: (number | null)[] = []
  raw.forEach((item: unknown, i) => {
    const { role, content, trap, ai_score } = (item ?? {}) as Record<string, unknown>
    if (role !== 'user' && role !== 'assistant') throw new InvalidInput(`messages[${i}].role: must be user or assistant`)
    if (typeof content !== 'string' || !content.trim()) throw new InvalidInput(`messages[${i}].content: must be a non-empty string`)
    if (content.length > MAX_CONTENT) throw new InvalidInput(`messages[${i}].content: max ${MAX_CONTENT} characters`)
    if (messages.at(-1)?.role === role) throw new InvalidInput('messages: roles must alternate')
    messages.push({ role, content: content.trim() })
    if (role === 'assistant') traps.push(readTrap(trap, content))
    else scores.push(typeof ai_score === 'number' && ai_score >= 0 && ai_score <= 1 ? ai_score : null)
  })
  const answers = scores.length
  if (messages.length > total * 2 || answers > total) throw new InvalidInput('messages: this interrogation is over')
  if (messages.at(-1)?.role !== 'user') throw new InvalidInput('messages: last message must come from the user')
  // Optional: unknown or missing entries become null.
  const rawTelemetry = (body as { telemetry?: unknown }).telemetry
  const list = Array.isArray(rawTelemetry) ? rawTelemetry : []
  const telemetry = Array.from({ length: answers }, (_, i) => readTelemetry(list[i]))
  return { messages, telemetry, traps, scores }
}
