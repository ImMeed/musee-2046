export type Trap = Record<string, unknown>
export type Turn = { role: 'guard' | 'visitor'; content: string; reaction?: string | null; question?: string | null; trap?: Trap | null; ai_score?: number }
export type Signal = { id: string; label: string; detail: string; weight: number }
export type Telemetry = { ms: number; typed: number; pasted: number; deleted: number }
export type Result = {
  reply: string; reaction: string | null; question: string | null; tactic: string | null; trap: Trap | null
  round: number; total_rounds: number
  /** Sapling: length-weighted average of the per-answer AI probabilities, in %. */
  suspicion: number; scores: number[]; low_confidence: boolean
  signals: Signal[]
  verdict?: 'human' | 'ai' | 'inconclusive'; verdict_reasoning: string | null; punchline: string | null
  uncertainty: string; complete: boolean
  against: Signal[]; in_favour: Signal[]
}
