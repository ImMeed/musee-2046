import type { ChatMessage } from "../llm";
import { readTrap, type Trap } from "./traps";
export interface GuardEnv {
  GROQ_API_KEY?: string; GROQ_MODEL: string; GUARD_JUDGE_MODEL?: string; GUARD_TOTAL_ROUNDS?: string;
  SAPLING_API_KEY?: string;
}
/** Keyboard behaviour for one visitor answer, measured in the browser. */
export interface Telemetry { ms: number; typed: number; pasted: number; deleted: number }
/** A deterministic clue. weight > 0 points to a machine, < 0 to a human. */
export interface Signal { id: string; label: string; detail: string; weight: number }
export interface GuardResult {
  reply: string; done: boolean; verdict?: "human" | "ai" | "inconclusive";
  reaction: string | null; question: string | null; tactic: string | null;
  /** Echo it back on this question's assistant message so the next answer can be checked. */
  trap: Trap | null;
  round: number; total_rounds: number;
  /** Sapling: length-weighted average of the per-answer AI probabilities, in %. The score. */
  suspicion: number;
  /** Sapling AI probability (0–1) of each answer, in order. Echo each back as that answer's ai_score. */
  scores: number[];
  /** Sapling flags short texts as low confidence: true for the latest answer. */
  low_confidence: boolean;
  /** The guard's own observations (traps, keyboard, typography). Shown, never counted in the score. */
  signals: Signal[];
  verdict_reasoning: string | null; punchline: string | null; uncertainty: string; complete: boolean;
  /** Final round: the guard's observations for and against (context only). */
  against: Signal[]; in_favour: Signal[];
}
export interface GuardRequest {
  messages: ChatMessage[]; telemetry: (Telemetry | null)[]; traps: (Trap | null)[];
  /** Sapling scores already computed for earlier answers (echoed by the client). */
  scores: (number | null)[];
}
export class InvalidInput extends Error {}

function readTelemetry(value: unknown): Telemetry | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const out: Partial<Telemetry> = {};
  for (const key of ["ms", "typed", "pasted", "deleted"] as const) {
    const x = v[key];
    if (typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1e8) return null;
    out[key] = Math.round(x);
  }
  return out as Telemetry;
}

export function validateRequest(body: unknown, total: number): GuardRequest {
  if (!body || typeof body !== "object" || !("messages" in body) || !Array.isArray(body.messages))
    throw new InvalidInput("Le champ messages doit être un tableau.");
  const messages: ChatMessage[] = [];
  const traps: (Trap | null)[] = [];
  const scores: (number | null)[] = [];
  for (const item of body.messages) {
    if (!item || typeof item !== "object" || !["user","assistant"].includes(item.role) ||
      typeof item.content !== "string" || !item.content.trim() || item.content.length > 2000)
      throw new InvalidInput("Message invalide (1 à 2000 caractères).");
    if (messages.at(-1)?.role === item.role) throw new InvalidInput("Les rôles doivent alterner.");
    messages.push({ role: item.role, content: item.content.trim() });
    if (item.role === "assistant") traps.push(readTrap(item.trap, item.content));
    else scores.push(typeof item.ai_score === "number" && item.ai_score >= 0 && item.ai_score <= 1 ? item.ai_score : null);
  }
  const answers = messages.filter(m => m.role === "user").length;
  if (messages.length > total * 2 || answers > total)
    throw new InvalidInput("Cette enquête est terminée.");
  if (messages.length && messages.at(-1)?.role !== "user")
    throw new InvalidInput("Une réponse du visiteur est attendue.");
  // Optional: older clients send no telemetry; unknown entries become null.
  const raw = "telemetry" in body && Array.isArray(body.telemetry) ? body.telemetry : [];
  const telemetry = Array.from({ length: answers }, (_, i) => readTelemetry(raw[i]));
  return { messages, telemetry, traps, scores };
}

/** Kept for callers that only need the messages. */
export const validateMessages = (body: unknown, total: number): ChatMessage[] => validateRequest(body, total).messages;
