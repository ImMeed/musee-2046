# Le gardien — Agent NULL (Role D, "To IA or not to BE")

The guard défi is integrated into the museum. This folder only keeps the jury material.

| What | Where |
|---|---|
| Panel (drawer, keyboard, mobile) | `web/src/defis/guard/Panel.tsx` + `guard.css`, `Seismograph.tsx`, `witness.ts`, `sounds.ts`, `openings.ts`, `api.ts` |
| Route `POST /api/guard` | `server/src/guard/guard.ts` → `engine.ts` (Sapling score, Groq questions via `src/llm.ts`), `traps.ts`, `signals.ts`, `prompts.ts` |
| Tests | `server/test/guard.test.ts`, `web/src/defis/guard/Panel.test.tsx` |
| Detection method | [docs/DETECTION_STRATEGY.md](docs/DETECTION_STRATEGY.md) |
| Test results | [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) |
| Demo | [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) |
| AI-visitor transcripts | [evaluation/](evaluation/) |

## Contract

`POST /api/guard` keeps the TEAM.md shape `{ messages } → { reply, done, verdict? }`, with
`verdict = { label: 'humain' | 'IA' | 'indécis', confidence, reasons, doubt }` (the 3D guard's
visor reads `label` through `setGuardMood`). Extra fields (`suspicion`, `scores`, `trap`,
`signals`…) feed the panel. The server is stateless: the panel echoes `trap` on each question,
`ai_score` on each answer, and a `telemetry` array, so each answer is scored once.

7 answers, then the verdict (`GUARD_TOTAL_ROUNDS`, 5 to 8). Verdict: Sapling's length-weighted
average ≥ 65 % → IA, ≤ 35 % → humain, otherwise indécis.

## Deploy

Two secrets, never committed:

```sh
cd server
npx wrangler secret put GROQ_API_KEY      # already used by the other défis
npx wrangler secret put SAPLING_API_KEY   # new: https://sapling.ai (AI detector)
```

Optional vars: `GUARD_JUDGE_MODEL` (default `GROQ_MODEL`), `GUARD_FALLBACK_MODEL`
(default `openai/gpt-oss-20b`), `GUARD_TOTAL_ROUNDS` (default 7). Without `SAPLING_API_KEY`
the guard answers a friendly 503 and the rest of the museum is unaffected.

Fonts: the panel uses the theme's `--font-display` (Archivo) and `--font-mono` (JetBrains Mono)
with system fallbacks; it loads no font itself.
