import type { ReviewRequest, ReviewResponse } from './types'

export class DocAgentError extends Error {}

const FALLBACK = "Le conservateur ne répond pas. Réessayez dans un instant."

async function post<T>(url: string, body: unknown, fallback: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new DocAgentError(fallback)
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string; errors?: string[] }) | null
  if (!res.ok || !data) {
    throw new DocAgentError(data?.error ?? data?.errors?.join(' · ') ?? fallback)
  }
  return data
}

export const reviewDraft = (req: ReviewRequest) =>
  post<ReviewResponse>('/api/docagent/review', req, FALLBACK)
