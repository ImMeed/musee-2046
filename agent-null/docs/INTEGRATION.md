# Integration — TypeScript Worker migration

Read `TEAM (1).md`. The active paths are `web/` and `server/`.
Do not integrate the legacy Python router.

## Server

Copy `server/src/guard/` into the team's Worker.
Reuse the team's `src/llm.ts`; this module calls its exact
`complete(system, messages, { apiKey, model, maxTokens? }): Promise<string>` contract.
The included adapter uses native fetch only, JSON object output and low reasoning effort for GPT-OSS.
It throws LLMBusy for 429. No runtime npm packages are required.

In Role A's fetch handler, handle POST /api/guard:
1. Read and bound JSON (70 KB maximum; see this shell's index.ts).
2. Call validateMessages(body, totalRounds(env)).
3. Call investigate(messages, env) and return JSON.
4. Map InvalidInput to 422; LLMBusy/LLMUnavailable to a friendly 503.
Do not overwrite the team's index.ts: merge only the guard route.
The response has the required reply/done/optional verdict plus panel diagnostics.

Set GROQ_MODEL and GUARD_JUDGE_MODEL in Wrangler vars (see this shell's
wrangler.jsonc), GROQ_API_KEY and SAPLING_API_KEY via Wrangler secrets
(or ignored .dev.vars locally), and optionally GUARD_TOTAL_ROUNDS (5–8).
Never expose the Sapling key (or its public key) to the browser.
Run `npm run types` after changing Wrangler configuration.
The generated worker-configuration.d.ts is the source of binding types.

This shell's assets binding points to ../web/dist and run_worker_first is true.
Its curl root is a minimal guard landing screen. Merge Role C's real terminal
routing into the same Worker. Keep Role A's MUSEUM_KV binding and Store;
the guard has no persistence and does not access museum data independently.
No KV ID or shared museum types are invented here.

## Frontend

The entry point is `web/src/defis/guard/Panel.tsx`, default export with onClose.
It currently wraps App.tsx; copy that file, api.ts, types.ts, witness.ts,
Seismograph.tsx, sounds.ts and guard.css with the panel when merging.
The panel follows musee-2046-design.md (night / amber / future tokens, Archivo +
JetBrains Mono, square 1px buttons). All its CSS is scoped under `.guard` and
it sizes itself on its own width (container queries), so it fits the 480px
drawer and phones. The hall must load the Archivo and JetBrains Mono fonts;
standalone.css and main.tsx are only the local preview, do not import them. Preserve the existing React, Lucide
and Framer Motion dependencies and stylesheet processing.
Register with Role A's registry:
```ts
{ id: "guard", label: "Le gardien", object: "Guard's booth",
  hotspot: { x: 18, y: 62 }, Panel: lazy(() => import("./guard/Panel")) }
```
The close button calls onClose. All requests use same-origin /api/guard.
guard.css is plain CSS with no Tailwind directives, so it works unchanged in
the team's Tailwind v4 app; do not copy this shell's Tailwind v3 / PostCSS config.
No shared museum hooks are present in this checkout. Obtain any exhibit
context from useMuseum() when integrating; do not add independent fetches.

## Verification

Build web, run server lint/typecheck/test, then start wrangler dev and hit
/api/guard/health and POST /api/guard with {"messages":[]}.
Check a human seven-answer session in the browser, drawer close/keyboard flow,
and the integrated terminal routes before deployment.
