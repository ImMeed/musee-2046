export interface GuardMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface Verdict {
  label: 'humain' | 'IA' | 'indécis'
  confidence: number
  reasons: string[]
  doubt: string
}

export interface GuardReply {
  reply: string
  done: boolean
  verdict?: Verdict
}

export class GuardError extends Error {}

const FALLBACK = 'Le gardien ne répond pas. Réessaie dans un instant.'

export async function askGuard(messages: GuardMessage[]): Promise<GuardReply> {
  let res: Response
  try {
    res = await fetch('/api/guard', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages }),
    })
  } catch {
    throw new GuardError(FALLBACK)
  }
  const data = (await res.json().catch(() => null)) as (Partial<GuardReply> & { error?: string }) | null
  if (!res.ok || !data || typeof data.reply !== 'string') {
    throw new GuardError(data?.error ?? FALLBACK)
  }
  return { reply: data.reply, done: data.done === true, verdict: data.verdict }
}
