# Architecture

The active runtime is a TypeScript Cloudflare Worker with a plain fetch handler.

```mermaid
flowchart LR
 UI[React panel] -->|POST /api/guard| W[Worker fetch handler]
 W --> P[Prosecutor]
 W --> D[Defender]
 P --> J[Agent NULL judge]
 D --> J
 J --> W
 W --> UI
 W --> A[ASSETS: built React app]
```

Every AI call passes through src/llm.ts::complete and uses native fetch.
Prosecutor and Defender independently receive the same transcript concurrently.
The judge receives both arguments and validated evidence. The detective's
original French comedy persona is preserved. The opening requires no model call.

The client owns the transcript. Requests are bounded and roles validated;
quotes must occur verbatim in visitor answers. Suspicion is clamped to 0–100.
Completion is enforced at the configured 5–8 answers, seven by default.
A final result has no question. No persistent conversation storage is used.

Worker secrets come from env, never from frontend variables.
Missing credentials, provider errors and rate limiting have sanitized errors.
Groq 429 becomes LLMBusy and HTTP 503, without waiting/retrying in the Worker.
Model output is JSON object mode with explicit local shape validation.
Provider calls time out after 20 seconds. Runtime dependencies: none.
The 10 ms CPU budget is a deployment constraint, not a locally proven metric.

run_worker_first lets the same Worker handle curl before static assets.
This shell supplies only a minimal curl landing response. Role C's full terminal
and Role A's shared Store/KV are integration dependencies, not replacements here.
