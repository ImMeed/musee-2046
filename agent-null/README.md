# Agent NULL — Le Paradoxe Humain

Active stack: React/Vite in `web/`, a plain TypeScript Cloudflare Worker in `server/`.
One Worker serves the built UI, the curl landing screen, and Groq requests.
This folder is a standalone handoff; the team's existing app is preserved at the
repository root. Read [HANDOFF.md](HANDOFF.md) before integrating.

## Run locally (PowerShell)

Dependencies are local to each directory. Node.js 22+ is recommended.

```powershell
cd web
npm.cmd install
npm.cmd run build
cd ../server
npm.cmd install
npm.cmd run types
npm.cmd run dev
```

Open **http://localhost:8787**. This is the complete app, served by one Worker.
No credentials are included. Copy `server/.dev.vars.example` to
`server/.dev.vars` and set the key locally.
Never put the key into Vite variables, source, or Wrangler vars.

For frontend hot reload, keep Wrangler running and open a second terminal:
```powershell
cd web
npm.cmd run dev
```
Vite serves http://localhost:5173 and proxies /api to port 8787.

## Checks

```powershell
cd server
npm.cmd run types
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```
Build web first: the Worker dry run reads `web/dist`.

## API and orchestration

`POST /api/guard` takes `{ messages: [{ role: "user" | "assistant", content: string }] }`.
Send an empty array for the opening, then the entire transcript ending in the latest visitor answer.
Optional: `telemetry: [{ ms, typed, pasted, deleted }]`, one entry per visitor answer, measured in the browser (see [detection strategy](docs/DETECTION_STRATEGY.md)).
Returns `{ reply, done, verdict? }`, plus reaction/question, the current trap, evidence, measured signals, tribunal/heuristic/final suspicion, and the verdict's punchline.
Seven answers by default; configured total must be 5–8.
Two independent counsel calls run concurrently on different models (`GROQ_MODEL`, `GUARD_DEFENDER_MODEL`); the judge follows on `GUARD_JUDGE_MODEL`. Each model has its own Groq quota; a busy model falls back once to another.
The browser retries a 503 twice (7 s, then 14 s) before showing an error.
All outbound AI calls use the shared `server/src/llm.ts::complete` function and native fetch.
429 maps to a friendly HTTP 503; the browser restores the visitor's draft for retry.
No server conversation storage, framework, SDK, database, or filesystem access at runtime.

The original French comedy persona applies to the detective only.
The result is entertainment and can misclassify human or AI writing.

## Team integration and deployment

See [integration](docs/INTEGRATION.md) and [test results](docs/TEST_RESULTS.md).
This checkout contains the guard module and its standalone shell, not the entire museum.
Role A supplies the real museum Store/KV, registry and shared hooks; Role C supplies the full curl screens.
No fabricated museum seed or KV namespace is included.

No deployment has been performed. When Role A approves deployment, from server:
```powershell
npx.cmd wrangler secret put GROQ_API_KEY
npx.cmd wrangler deploy
```
Use the team's existing Worker configuration instead of deploying this shell separately.
