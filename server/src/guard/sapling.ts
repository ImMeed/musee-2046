// Sapling AI detector: https://sapling.ai/docs/api/detector
// Returns the probability (0–1) that a text was written by an AI. Called only from the Worker
// with the secret key, one answer at a time (single answers separate humans from AIs far better
// than the whole transcript scored as one text). Not an LLM call, so it does not go through llm.ts.
import { GuardUnavailable } from './types.ts'

export const SAPLING_ENDPOINT = 'https://api.sapling.ai/api/v1/aidetect'

export interface Detection { score: number; lowConfidence: boolean }

export async function detect(text: string, apiKey: string | undefined, fetcher: typeof fetch = fetch): Promise<Detection> {
  if (!apiKey) throw new GuardUnavailable('Le détecteur du gardien n’est pas branché (clé Sapling absente).')
  let response: Response
  try {
    response = await fetcher(SAPLING_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: apiKey, text, sent_scores: false }),
      signal: AbortSignal.timeout(10000),
    })
  } catch {
    throw new GuardUnavailable('Le détecteur du gardien est injoignable, réessaie dans un instant.')
  }
  if (response.status === 429) throw new GuardUnavailable('Le détecteur est saturé…', true)
  if (!response.ok) throw new GuardUnavailable('Le détecteur du gardien est en panne, réessaie dans un instant.')
  const data = (await response.json().catch(() => null)) as { score?: unknown; low_confidence?: unknown } | null
  if (typeof data?.score !== 'number' || !Number.isFinite(data.score)) {
    throw new GuardUnavailable('Le détecteur du gardien a bafouillé, réessaie dans un instant.')
  }
  return { score: Math.max(0, Math.min(1, data.score)), lowConfidence: data.low_confidence === true }
}

/**
 * Average of the per-answer scores, weighted by answer length: a five-word answer is noise for
 * any detector and should not count as much as a paragraph. Returns a percentage.
 */
export function average(scores: number[], answers: string[]): number {
  const weights = answers.map((a) => Math.max(a.length, 1))
  const total = weights.reduce((s, w) => s + w, 0)
  return Math.round((scores.reduce((s, x, i) => s + x * (weights[i] ?? 1), 0) / total) * 100)
}
