# Local development without workerd

`wrangler dev` runs the Worker inside `workerd`. On some Linux hosts workerd
crashes (SIGSEGV, `memory allocation of 256 bytes failed`) even for a minimal
Worker, so local curl tests reset or time out. `node-server.mjs` runs the
**same** `src/index.ts` on plain Node instead. No extra dependency.

| Binding | In the Node dev server |
|---|---|
| `ASSETS` | files from `../web/dist`, with the single-page-application fallback |
| `MUSEUM_KV` | in memory; set `KV_FILE` to keep it in a local JSON file |
| `GROQ_API_KEY`, `GROQ_MODEL` | environment, then `.dev.vars`, then `wrangler.jsonc` vars |

Nothing is written to the deployed site or to production KV.

## Start

Needs Node 22.7 or newer (`--experimental-transform-types`).

```sh
cd web && npm run build          # web/dist, including data/exhibits.json
cd ../server && npm run dev:node # http://127.0.0.1:8787
```

Options: `PORT=8790`, `HOST=0.0.0.0` (reach it from another device),
`KV_FILE=.wrangler/node-kv.json` (lit rooms survive restarts; `.wrangler/` is
gitignored). The server refuses to start if something already answers on the
port, because a stale `workerd` or another project's dev server on the same port
silently takes the requests.

## Test

```sh
npm run smoke:local                          # 5 rounds against 127.0.0.1:8787
BASE=http://127.0.0.1:8790 ROUNDS=20 bash dev/smoke.sh
```

Every request uses `curl -sL --max-time 10`. The script checks `/`, `/salles`,
`/salle/climat`, `/expo/accord-de-paris`, `/api/state`, then lights the room
with `POST /api/rooms/climat/light` and checks that `/api/state` and the room
page show it lit. It refuses to POST anywhere but localhost unless
`ALLOW_REMOTE_WRITE=1`.

Single requests:

```sh
curl -sL --max-time 10 http://127.0.0.1:8787/
curl -sL --max-time 10 http://127.0.0.1:8787/salle/climat
curl -s  --max-time 10 -X POST http://127.0.0.1:8787/api/rooms/climat/light
curl -s  --max-time 10 http://127.0.0.1:8787/api/state
```

## What this does not cover

It tests routing, rendering and the lighting flow, not workerd itself, Workers
limits (10 ms CPU) or TLS. Before the jury, run the same GET checks against the
deployed HTTPS URL. An HTTPS check of a *local* server needs a tunnel, for
example `cloudflared tunnel --url http://127.0.0.1:8787` (a separate binary,
not an npm dependency). It makes your local server public while it runs.

## Diagnosing the workerd crash on Linux

Collect these before reporting it to https://github.com/cloudflare/workerd/issues:

```sh
uname -r; node -v; npx wrangler --version
ss -ltnp 'sport = :8787'; pgrep -af workerd     # stale or duplicate listeners
ulimit -v                                        # should be unlimited
cat /proc/sys/vm/overcommit_memory               # 2 makes V8's large reservations fail
sysctl vm.max_map_count
coredumpctl list workerd && coredumpctl info workerd | head -80
sudo ausearch -m avc -ts recent | grep -i workerd   # SELinux denials
```

`memory allocation of … failed` is the abort message of a failed allocation, so
the process could not map memory. Address-space limits (`ulimit -v`, strict
overcommit, a container or sandboxed terminal) are the first things to rule out.
If none apply, boot the previous kernel from GRUB and retry: if workerd is
stable there, the crash is specific to this kernel.
