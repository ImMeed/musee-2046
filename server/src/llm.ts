import type { ChatMessage } from '../../web/src/shared/types.ts'

export class LLMBusy extends Error {
  constructor() {
    super('LLM rate limited')
    this.name = 'LLMBusy'
  }
}

const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions'

export async function complete(
  system: string,
  messages: ChatMessage[],
  opts: {
    apiKey: string
    model: string
    maxTokens?: number
    fetcher?: typeof fetch
    /** Opt-in: ask Groq for a JSON object (response_format json_object). */
    json?: boolean
    /** Opt-in, gpt-oss models: reasoning effort; the reasoning text itself is left out of the reply. */
    reasoningEffort?: 'low' | 'medium' | 'high'
  },
): Promise<string> {
  if (!opts.apiKey) throw new Error('GROQ_API_KEY not set')
  const fetcher = opts.fetcher ?? fetch
  const res = await fetcher(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify({
      model: opts.model,
      messages: [{ role: 'system', content: system }, ...messages],
      max_tokens: opts.maxTokens ?? 600,
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
      ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort, include_reasoning: false } : {}),
    }),
  })
  if (res.status === 429) throw new LLMBusy()
  if (!res.ok) throw new Error(`LLM request failed with status ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  return data.choices?.[0]?.message?.content ?? ''
}
