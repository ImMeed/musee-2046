# Handoff — context for the next Claude session

Paste or point the new session at this file. Written 2026-12-03.

## The event
- Nuit de l'Info 2026, **Thu 3 Dec 16:39 → Fri 4 Dec 08:01**. Sites must stay online until **Fri 11 Dec** (curl défi rule).
- National subject chosen: **"le musée des réussites de l'Humanité" (2006–2046)**. You typed a prompt into an obscure AI, saw 2046, came back; *"vos souvenirs du futur commencent déjà à s'effacer. Le temps presse."* Museum must be open and accessible to as many people as possible.
- Défis entered (besides the national subject): **curl-moi ça**, **Data Detective**, **Débranchez le serveur!**, **DocAgent**, **To IA or not to BE**. Their requirements are summarised per role in `TEAM.md` §6.

## What we decided
- **Concept:** a dark 2046 museum hall styled after basement.studio's home page (3D room whose objects glow on hover and open sections; their "Human / Machine" toggle gives a plain-text site, which mirrors our curl défi).
- **Hall objects, one per défi:** archway → rooms (national), guard's booth → chatbot, CRT terminal → curl, curator's desk → DocAgent, Hall of Fame scoreboard → Data Detective, live visitors' wall → P2P. Each défi also has a direct link `/?defi=<id>` and a "Défis" menu entry.
- **Golden rule:** no défi is a separate app; all read/write the same museum data.
- **Story pieces kept, in build order:** guard = the chatbot; Prompt Terminal wake-up animation; fading memories (unseen exhibits drawn as grey outlines); torch cursor in a dim (never black) hall + "lights on" button; 3D outline hall; mammoth-skeleton fetch gag; chases last/cut. Full ranking in `TEAM.md` §2.
- **AI provider: Groq** (free tier), called only from the back end. Rate limits are per org and per model (one source: `openai/gpt-oss-120b` ≈ 30 req/min, ~8K tokens/min); check the console. DocAgent's multi-agent flow is the most likely to hit limits.

## Open decisions (ask the user first)
1. Who holds the Groq key; which model(s).
2. Team size and names per role (A–F in `TEAM.md`). User never gave team size.
3. Who owns the Cloudflare account.
4. Plan execution method (subagent-driven or native).

## Hosting — DECIDED: Cloudflare Workers Free, back end stays Python
The user chose this after seeing a Vercel comparison and the risks below. Don't reopen it unless the spike (plan Task 0) fails.
- Python runs in Pyodide; FastAPI via `from workers import asgi; Default = asgi.entrypoint(app)`; tooling `uv run pywrangler dev|deploy`, Python ≥ 3.13.
- Frontend served by Workers Static Assets (`assets.directory = ../web/dist`, binding `ASSETS`, `run_worker_first: true`); a FastAPI catch-all proxies to `env.ASSETS.fetch(...)`.
- Storage: KV binding `MUSEUM_KV`. Seed data is `web/public/data/exhibits.json`, read by the Worker through `ASSETS`.
- Groq: plain `httpx.AsyncClient` POST to `https://api.groq.com/openai/v1/chat/completions` (only async HTTP clients work on Python Workers; avoids depending on the Groq SDK under Pyodide).
- **Risks:** 10 ms CPU per request on the free plan; packages must be pure Python or shipped with Pyodide. **Plan Task 0 is a 45-minute spike that measures both before any building.** If it fails, stop and ask the user (options: Workers Paid $5/month, or TypeScript).

### Spike result
_Not run yet._

## Files
- `TEAM.md` — team guide and spec: build order, stack, repo layout, contracts (`Exhibit`, `useMuseum()`, défi registry, API routes), per-role checklists, checkpoints (19:00 skeleton live, 22:00 rooms + hall, 03:00 défis, 05:00 freeze, 06:30 submit).
- `docs/superpowers/plans/2026-12-03-musee-2046-foundation.md` — plan for ranks 0–2, adapted to Cloudflare + Python: Task 0 spike, then scaffold, data contract, KV store + API, curl detection + Groq client, `useMuseum` + registry, rooms, 2D hall, deploy + smoke test.
- Nothing is coded, committed or deployed. No git repo yet (plan Task 1 runs `git init` in this folder; the user's home folder is itself a git repo — don't use that one).

## Assets found
- 3D: NASA 3D Resources (JWST, Ingenuity, Perseverance — check each licence); Smithsonian Open Access (CC0, GLB) mostly older objects.
- Effects: three.js `HalftonePass`, `pmndrs/postprocessing`, `niccolofanton/dithering-shader` (R3F, MIT).
- Don't copy basement.studio's code, models, photos, logo or fonts — ideas only.

### Source links
- Reference site: https://basement.studio/ and https://basement.studio/people
- Smithsonian Open Access (CC0 3D, GLB): https://www.si.edu/openaccess · FAQ: https://dashboard.si.edu/openaccess/faq · bulk mirror: https://source.coop/harvard-lil/smithsonian-open-access
- Sketchfab CC0 cultural heritage: https://sketchfab.com/blogs/community/sketchfab-launches-public-domain-dedication-for-3d-cultural-heritage
- Polish museum scans (mostly CC0): https://www.cgchannel.com/2021/04/get-1000-free-3d-models-of-objects-from-polish-museums/
- SMK Venus de Milo (CC0): https://sketchfab.com/3d-models/venus-de-milo-statuestexturingchallenge-smk-2983d92ac4e744f485492580ca7629f2
- NASA 3D Resources: https://github.com/nasa/NASA-3D-Resources (from memory, not checked tonight; check each licence)
- three.js HalftonePass: https://threejs.org/docs/pages/HalftonePass.html
- pmndrs/postprocessing: https://github.com/pmndrs/postprocessing
- Dithering shader (R3F, MIT): https://github.com/niccolofanton/dithering-shader
- Codrops dithering tutorial: https://tympanus.net/codrops/2025/06/04/building-a-real-time-dithering-shader/
- react-gallery-3d: https://www.npmjs.com/package/react-gallery-3d · reference gallery: https://github.com/cynthiachiu/3D-Art-Gallery
- Image-to-3D (check licences): TRELLIS https://github.com/microsoft/TRELLIS · Hunyuan3D https://github.com/Tencent-Hunyuan/Hunyuan3D-2
- Groq rate limits: https://console.groq.com/docs/rate-limits
- Cloudflare FastAPI on Python Workers: https://developers.cloudflare.com/workers/languages/python/packages/fastapi/ · packages: https://developers.cloudflare.com/workers/languages/python/packages · limits: https://developers.cloudflare.com/workers/platform/limits
- Défis list: https://www.nuitdelinfo.com/defis · national subject PDF: https://www.nuitdelinfo.com/materiel_communication/2026/sujets/LaNuitDeLInfo2026-Sujet-1-Musee-2026.pdf

## How the user wants to work
- Push back and criticise ideas; don't just comply.
- Never add a dependency without asking. Never commit or push unless asked in that conversation. Conventional Commits, no AI trailers.
- Run lint, typecheck and tests before calling work done; report what ran.
- Several dev servers run on this machine: confirm which app answers on a port.
