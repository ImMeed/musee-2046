export interface ChatMessage { role: "user" | "assistant"; content: string }
export class LLMBusy extends Error {}
export class LLMUnavailable extends Error {}

export async function complete(
  system: string,
  messages: ChatMessage[],
  opts: { apiKey: string; model: string; maxTokens?: number },
): Promise<string> {
  if (!opts.apiKey) throw new LLMUnavailable("Clé Groq absente.");
  let response: Response;
  try {
    response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: opts.model, messages: [{ role: "system", content: system }, ...messages],
        response_format: { type: "json_object" }, max_completion_tokens: opts.maxTokens ?? 800,
        ...(opts.model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low", include_reasoning: false } : {}),
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch { throw new LLMUnavailable("Connexion Groq indisponible."); }
  if (response.status === 429) throw new LLMBusy("Le guichet est occupé. Réessayez dans quelques secondes.");
  if (!response.ok) throw new LLMUnavailable("Le service IA est temporairement indisponible.");
  const data = await response.json() as { choices?: { message?: { content?: unknown } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new LLMUnavailable("Réponse IA vide.");
  return content;
}
