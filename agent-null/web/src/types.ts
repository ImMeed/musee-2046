export type Trap = Record<string, unknown>
export type Turn = { role: 'guard' | 'visitor'; content: string; reaction?: string | null; question?: string | null; trap?: Trap | null }
export type Evidence = { quote: string; observation: string; weight: number }
export type Signal = { id: string; label: string; detail: string; weight: number }
export type Telemetry = { ms: number; typed: number; pasted: number; deleted: number }
export type Result = {
  reply: string; reaction: string | null; question: string | null; tactic: string | null; trap: Trap | null
  round: number; total_rounds: number
  suspicion: number; tribunal_suspicion: number; heuristic_suspicion: number
  evidence: Evidence[]; signals: Signal[]; prosecutor: string; defender: string
  verdict?: 'human' | 'ai' | 'inconclusive'; verdict_reasoning: string | null; punchline: string | null
  uncertainty: string; complete: boolean
  against: Signal[]; in_favour: Signal[]
}
