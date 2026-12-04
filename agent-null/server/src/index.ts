import { investigate, totalRounds } from "./guard/engine";
import { InvalidInput, validateRequest } from "./guard/types";
import { LLMBusy, LLMUnavailable } from "./llm";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function readBody(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.includes("application/json")) throw new InvalidInput("JSON requis.");
  const reader = request.body?.getReader();
  if (!reader) throw new InvalidInput("Corps JSON requis.");
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 70000) { await reader.cancel(); throw new InvalidInput("Requête trop volumineuse."); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new InvalidInput("JSON invalide."); }
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    try {
      if (request.method === "GET" && /curl/i.test(request.headers.get("user-agent") ?? "")) {
        const text = path === "/" ?
          "MUSEE 2046 - AGENT NULL\nUn retour du futur, sept questions, une enquete.\nLe gardien doute de tout, surtout de ses conclusions.\nOuvrez le site dans un navigateur pour commencer.\n\nCommandes :\n  curl /\n  curl /api/guard/health\n" :
          path === "/api/guard/health" ? "Agent NULL : OK (Cloudflare Worker)\n" :
          "Ce module expose seulement le gardien. Retour : curl /\n";
        return new Response(text, { status: path === "/" || path === "/api/guard/health" ? 200 : 404,
          headers: { "Content-Type": "text/plain; charset=utf-8", Vary: "User-Agent" } });
      }
      if (path === "/api/guard/health" && request.method === "GET")
        return json({ status: "ok", detector: "sapling", provider: "groq", runtime: "cloudflare-worker" });
      if (path === "/api/guard") {
        if (request.method !== "POST") return new Response(null,{status:405,headers:{Allow:"POST"}});
        const { messages, telemetry, traps, scores } = validateRequest(await readBody(request), totalRounds(env));
        return json(await investigate(messages,env,telemetry,traps,scores));
      }
      if (path.startsWith("/api/")) return json({ detail: "Route inconnue." },404);
      const asset = await env.ASSETS.fetch(request);
      const response = new Response(asset.body,asset);
      response.headers.append("Vary","User-Agent");
      return response;
    } catch (error) {
      if (error instanceof InvalidInput) return json({detail:error.message},422);
      if (error instanceof LLMBusy || error instanceof LLMUnavailable) return json({detail:error.message},503);
      return json({ detail: "Le poste de garde est temporairement indisponible." },502);
    }
  },
};
