# Musée 2046 — team guide

Nuit de l'Info 2026 · **Thursday 3 Dec 16:39 → Friday 4 Dec 08:01**
Read this whole page before you write code. It is short on purpose.

## 1. What we are building

National subject: *the museum of Humanity's achievements, 2006–2046.* You typed a prompt into an obscure AI, saw 2046, came back, and your memories of the future are fading.

Our museum: a dark entrance **hall**, drawn like basement.studio's home page. Six objects in the hall glow when you point at them. Each one opens one part of the site:

| Hall object | Défi | Owner |
|---|---|---|
| Archway to the rooms | National subject: rooms + exhibits | **Role B** |
| Guard's booth | To IA or not to BE | **Role D** |
| Old CRT terminal | curl-moi ça | **Role C** |
| Curator's desk + typewriter | DocAgent | **Role E** |
| Hall of Fame scoreboard | Data Detective | **Role F** |
| Live visitors' wall | Débranchez le serveur | **Role F** (or G) |

**Role A** (lead) builds the skeleton, the hall, the shared data and the deploy, then integrates.
Put names next to roles in the team chat. One person can hold two roles.

**Golden rule:** no défi is a separate app. Every défi reads or writes the **same museum data**. A jury that clicks your object must see the museum, not a demo bolted on.

## 2. Build order (we stop wherever the night ends)

| # | What | Why this rank |
|---|---|---|
| 0 | Repo, shared data, live URL | Everyone is blocked without it |
| 1 | Museum rooms + exhibit pages + content | Main jury; required |
| 2 | 2D hall with the 6 clickable objects + "Défis" menu list + keyboard | How juries find their défi |
| 3 | The 5 défi panels (in parallel, one owner each) | The prizes |
| 4 | The guard's personality | Comes free with the chatbot |
| 5 | Fading memories: exhibits nobody has looked at are drawn as grey outlines; seen or voted ones are solid | Cheap, carries the story |
| 6 | Torch cursor in a dim hall + a "lights on" button | Atmosphere. Room is never black, text never dimmed |
| 7 | Prompt Terminal "wake-up" animation: everything comes alive once | One animation, not a game |
| 8 | 3D outline hall replacing the 2D one (same 6 objects) | Biggest wow, biggest risk |
| 9 | Mammoth skeleton playing fetch on the loading screen | Gag |
| 10 | Chases through the halls | Cut unless everything else is done |

**Nothing from 4 onward starts before 0–2 work on the live URL.**

## 3. Stack

| Layer | Choice | Why |
|---|---|---|
| Front end | Vite, React, TypeScript, Tailwind CSS v4, React Router | Fast to start, one app for every défi |
| 3D (rank 8 only) | three, @react-three/fiber, @react-three/drei, postprocessing | Outline / halftone looks are ready-made |
| P2P | trystero (WebRTC, public signalling, no server of ours) | Meets "the back end doesn't relay exchanges" |
| Back end | **TypeScript Worker on Cloudflare**, plain `fetch` handler (no framework), tooling `wrangler` | One Worker serves the site (Workers Static Assets, `run_worker_first`), the curl text version and the AI calls. Switched from Python on 3 Dec: the spike showed Python on Workers can't do HTTPS through httpx, spikes over 10 ms CPU, fills the 3 MiB limit and its tooling breaks on Windows. TS: 0–2 ms CPU, 0.35 KiB upload |
| Storage | Cloudflare **KV** (binding `MUSEUM_KV`) for DocAgent additions and lit rooms; `web/public/data/exhibits.json` is the read-only seed | Workers have no writable filesystem |
| AI | Groq API (free tier), OpenAI-compatible endpoint `https://api.groq.com/openai/v1/chat/completions`, called with plain `fetch` only from the Worker; model in `GROQ_MODEL` | No SDK needed. Free tier is rate-limited per org and per model (429): check the Groq console, keep prompts short |
| Tests / lint | Vitest + oxlint + `tsc` in both `web/` and `server/` | Server tests call `worker.fetch(request, fakeEnv())` directly |
| Hosting | Cloudflare Workers Free | No sleep, so curl's 10 s timeout is safe; stays online until **Fri 11 Dec**. **Risk: 10 ms CPU per request** on the free plan. Keep handlers light; heavy text work in the browser |

**Worker rules — for everyone touching `server/`:**
- Outbound HTTP only with `fetch`. Never block the request on heavy CPU work: 10 ms CPU per request on the free plan.
- No npm package in `server/` without asking Role A (the Worker must stay small and fast).
- No filesystem at runtime; read/write museum data through `Store`.
- Types for the Worker env come from `npm run types` (`wrangler types`); rerun it after changing `wrangler.jsonc`.

Ask Role A before adding any other library.

## 4. Repo layout

```
musee-2046/
  web/public/data/exhibits.json ← THE museum content (rooms + exhibits). Single source.
                              Shipped as a static asset; the Worker reads it through ASSETS.
  server/                   ← the Cloudflare Worker (TypeScript)
    wrangler.jsonc          ← Worker config: assets = ../web/dist, KV binding, vars
    src/index.ts            ← fetch handler: routes, curl detection, fallback → ASSETS
    src/models.ts           ← Exhibit / Room validation (types come from web/src/shared/types.ts)
    src/store.ts            ← Store over KV (in-memory fake in tests)
    src/llm.ts              ← complete(system, messages, opts) → string  (only AI entry point)
    src/terminal/           ← Role C: text version for curl
    src/guard/              ← Role D: chatbot logic
    src/docagent/           ← Role E: agents
    test/
  web/
    src/shared/types.ts     ← THE type contract, imported by web and server. Change only via Role A
    src/shared/museum.tsx   ← useMuseum() hook: the ONLY way to read/write museum data
    src/shared/api.ts       ← fetch helpers for /api/*
    src/hall/               ← Role A: hall + hotspots
    src/museum/             ← Role B: rooms + exhibit pages
    src/defis/registry.ts   ← one line per défi
    src/defis/<id>/Panel.tsx← your défi's entry point
```

## 5. The contracts (do not break these)

### Museum data — `web/public/data/exhibits.json`

```ts
type RoomId = "sante" | "espace" | "numerique" | "climat" | "societe";

interface Room { id: RoomId; title: string; theme: string; order: number }

interface Exhibit {
  id: string;            // kebab-case slug, unique, e.g. "vaccins-arnm"
  title: string;         // ≤ 60 chars
  year: number;          // 2006–2046 inclusive
  room: RoomId;
  kind: "real" | "imagined";   // real = 2006–2026 and verifiable
  summary: string;       // ≤ 280 chars, plain text (also shown in curl)
  body: string;          // plain text, paragraphs separated by \n\n
  sources: string[];     // URLs; at least 1 when kind = "real"
  image?: string;        // path under web/public/, self-hosted, open licence
  model?: string;        // .glb path, rank 8 only
  addedBy: "team" | "docagent";
}
```

### Front end — `useMuseum()`

```ts
const {
  rooms, exhibits,               // from /api/exhibits
  addExhibit,                    // (draft) => Promise<Exhibit>   (DocAgent)
  litRooms, lightRoom,           // shared with curl (Terminal)
  votes, castVote,               // P2P-synced votes { voteId, exhibitId, peerId, at }[]
  peers,                         // live visitors (P2P)
  seen, markSeen,                // fading memories (rank 5)
} = useMuseum();
```
Until Role F's P2P layer lands, `votes`/`peers` are a local stub with the same shape. Don't fetch museum data any other way.

### Défi entry point

Défi ids (folder names): `musee` (B), `terminal` (C), `guard` (D), `docagent` (E), `halloffame` (F), `visitors` (F).
Each défi exports one default React component and adds one line to `src/defis/registry.ts`:

```ts
// src/defis/<id>/Panel.tsx
export default function Panel({ onClose }: { onClose: () => void }) { … }

// src/defis/registry.ts
{ id: "guard", label: "Le gardien", object: "Guard's booth", hotspot: { x: 18, y: 62 },
  Panel: lazy(() => import("./guard/Panel")) }
```
The hall opens your Panel in a shared side drawer. Your panel must work inside a 480 px-wide drawer and full-screen on mobile, with keyboard only.

### Back end

| Route | Owner | Contract |
|---|---|---|
| `GET /api/exhibits` | A | `{ rooms: Room[], exhibits: Exhibit[] }` |
| `POST /api/exhibits` | A | body `ExhibitDraft` (Exhibit without `id`, `addedBy`) → `Exhibit`, 422 on invalid |
| `GET /api/state` | A | `{ litRooms: RoomId[] }` |
| `POST /api/rooms/{id}/light` | A | → `{ litRooms }` (used by web **and** curl) |
| any `GET` from curl | C | `text/plain; charset=utf-8`, ≤ 80 columns, < 10 s |
| `POST /api/guard` | D | `{ messages: {role:"user"\|"assistant", content}[] }` → `{ reply, done, verdict? }` |
| `POST /api/docagent/*` | E | E defines; must end by calling `POST /api/exhibits` |

All AI calls go through `src/llm.ts` → `complete(system: string, messages: ChatMessage[], opts: { apiKey: string; model: string; maxTokens?: number }): Promise<string>`. It throws `LLMBusy` on a Groq 429; routes turn that into HTTP 503 with a friendly message. Secrets come from the Worker env (`env.GROQ_API_KEY`, `env.GROQ_MODEL`), set with `npx wrangler secret put GROQ_API_KEY`; locally in `server/.dev.vars`. Never commit `.dev.vars` or `.env`.

## 6. What each role must deliver (from the défi rules)

**B — Museum (national subject)**
- 5 themed rooms, ≥ 4 exhibits each, mixing real (2006–2026, with sources) and imagined (2027–2046).
- Room page + exhibit page. Readable without 3D, keyboard, good contrast, alt text.
- Images: your own or open licence only, self-hosted.

**C — Terminal (curl-moi ça)** — jury runs `curl -sL --max-time 10 https://our-site`
- Root: name, 3-line pitch, list of commands. **No HTML. Eliminatory.**
- ≥ 3 screens by path (`/salles`, `/salle/<roomId>`, `/expo/<exhibitId>`), real data from `exhibits.json`.
- One state change: `curl -X POST …/api/rooms/<id>/light` → visible in curl **and** on the web.
- Panache: ANSI colours, ASCII museum map. 80 columns, UTF-8. Static screens first, animation last.
- Hall panel: shows the commands to copy + a preview.

**D — Guard (To IA or not to BE)**
- Guard suspects you're the AI that sent you to 2046. 5–8 visitor answers, then automatic verdict with reasons and admitted uncertainty.
- Teasing, never personal attacks. Visitor can leave any time.
- Jury will test with a human and with an AI: test both yourselves.

**E — Curator's desk (DocAgent)**
- Submit text or import a file → chat with the assistant → targeted corrections/rewrites.
- Agents: analyse → correct → check consistency (year in range, contradictions with existing exhibits, missing sources) → structured summary.
- **Show the diff before accepting.** Export (Markdown or JSON). Accept = `addExhibit()` → it appears in the museum.

**F — Visitors' wall + Hall of Fame (Débranchez le serveur + Data Detective)**
- P2P: votes, live torches/cursors and a shared memory wall go **browser to browser** (trystero). The server never relays them.
- README section: what the back end does (exhibits + lit rooms only), why, and the limits (moderation, persistence, trust).
- Hall of Fame: ranking from votes. From the ranking the user can: see the source votes + the counting rule; replay a duplicate vote and compare before/after; accept the correction or leave it flagged, with a reason that stays visible.

## 7. How to work so integration is easy

1. `git pull`, then branch `defi/<id>` (or `museum`, `hall`).
2. Only touch **your folder** + **your one line** in `registry.ts`. Need a change in `web/src/shared/` or `server/src/models.ts`? Ask Role A.
3. Start from the stub: your Panel must render on day one, even if it says "coming soon".
4. Small commits, Conventional Commits (`feat:`, `fix:`), push often. Merge to `main` through a PR that Role A merges.
5. Before every PR: `npm run lint && npm run typecheck && npm run test` in `server/`, `npm run lint && npm run test && npm run build` in `web/`. Before merging anything that touches `server/`, also run `npm run build` in `web/` then `npm run dev` in `server/` and hit your route once.
6. Write your défi's README section (what it does, how the jury tests it).

## 8. Checkpoints

| Time | Done |
|---|---|
| 19:00 | Skeleton live on the public URL, every Panel shows a stub |
| 22:00 | Rooms with real content, hall with 6 working objects |
| 03:00 | Every défi working end to end on the live URL |
| 05:00 | **Feature freeze.** Only fixes, content, polish |
| 06:30 | Submit everything (pick the museum subject on the team page first) |
| 08:01 | Deadline |

## 9. Still to decide

- Who owns the Cloudflare account (Workers + KV), and adds teammates to it.
- Who holds the Groq API key, and which model(s) we use (check the console's limits page for requests and tokens per minute).
- Team names per role.
- Check the official rules on AI use and on entering one project in several défis.
