// Sapling AI detector: https://sapling.ai/docs/api/detector
// Returns the probability (0–1) that a text was written by an AI. Called only from the Worker
// with the secret key, one answer at a time (single answers separate humans from AIs far better
// than the whole transcript scored as one text).
import { LLMBusy, LLMUnavailable } from "../llm";

export interface Detection { score: number; lowConfidence: boolean }

export async function detect(text: string, apiKey: string | undefined): Promise<Detection> {
  if (!apiKey) throw new LLMUnavailable("Clé Sapling absente.");
  let response: Response;
  try {
    response = await fetch("https://api.sapling.ai/api/v1/aidetect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: apiKey, text, sent_scores: false }),
      signal: AbortSignal.timeout(10000),
    });
  } catch { throw new LLMUnavailable("Détecteur Sapling injoignable."); }
  if (response.status === 429) throw new LLMBusy("Le détecteur est saturé. Réessayez dans quelques secondes.");
  if (!response.ok) throw new LLMUnavailable("Le détecteur Sapling est temporairement indisponible.");
  const data = await response.json() as { score?: unknown; low_confidence?: unknown };
  if (typeof data.score !== "number" || !Number.isFinite(data.score)) throw new LLMUnavailable("Score Sapling invalide.");
  return { score: Math.max(0, Math.min(1, data.score)), lowConfidence: data.low_confidence === true };
}

/**
 * Average of the per-answer scores, weighted by answer length: a five-word answer is noise for
 * any detector and should not count as much as a paragraph. Returns a percentage.
 */
export function average(scores: number[], answers: string[]): number {
  const weights = answers.map(a => Math.max(a.length, 1));
  const total = weights.reduce((s, w) => s + w, 0);
  return Math.round((scores.reduce((s, x, i) => s + x * weights[i], 0) / total) * 100);
}
