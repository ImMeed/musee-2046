# Agent NULL — Le Paradoxe Humain

Active stack: React/Vite in `web/`, a plain TypeScript Cloudflare Worker in `server/`.
One Worker serves the built UI, the curl landing screen, and Groq/Sapling requests.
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
`server/.dev.vars` and set GROQ_API_KEY and SAPLING_API_KEY locally.
Never put either key into Vite variables, source, or Wrangler vars.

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
Returns `{ reply, done, verdict? }`, plus reaction/question, the current trap, per-answer detector scores, measured signals, suspicion, and the verdict's punchline.
Seven answers by default; configured total must be 5–8.
Sapling scores each new answer through server-side fetch. Earlier scores travel with the transcript.
The score is averaged by answer length; the Groq judge writes the reaction/question or explains the final verdict.
The judge uses GUARD_JUDGE_MODEL and can fall back to GROQ_MODEL when busy or returning invalid output.
The browser retries a 503 twice (7 s, then 14 s) before showing an error.
Groq calls use `server/src/llm.ts::complete`; Sapling calls use `server/src/guard/sapling.ts`. Both use native fetch from the Worker.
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
npx.cmd wrangler secret put SAPLING_API_KEY
npx.cmd wrangler deploy
```
Use the team's existing Worker configuration instead of deploying this shell separately.
