# `curl-moi ça` terminal client

The Cloudflare Worker serves the same museum to browsers and terminal clients.
It reads the shared catalog and lit-room state through `Store`. A request whose
user agent is `curl/`, `wget/` or `httpie/` gets UTF-8 plain text; browsers get
the React site.

| Route | Terminal screen |
|---|---|
| `/` | The ticket (aller-retour 2026 ⇄ 2046), the three-line pitch, which rooms are lit, and the commands |
| `/salles` | Every room, its exhibit count and its light |
| `/salle/<roomId>` | A room's exhibits by year, and how to relight it |
| `/expo/<exhibitId>` | One exhibit: summary, text and sources |
| `/credits` | Licences of the 3D models |
| `/visite` | Points to the browser-only 3D tour and to `/salles` |
| `POST /api/rooms/<roomId>/light` | Lights a room for curl and for the website (Role A's route) |

Every screen fits 80 columns, including with the production URL: a command that
does not fit beside its label goes on its own line, never cut. A test renders
every screen, room and exhibit, lit and unlit, with the production URL.

## Status

Done on `defi/terminal`:

- Ticket opening screen, with lit rooms, a real exhibit and the credits link.
- All screens within 80 columns with `https://musee-2046.quitaquota.workers.dev`.
- Lighting is visible on the web: the hall's terminal panel shows each room as
  ☀ allumée or ○ éteinte from the shared state, with a "Rallumer" button.
- `curl /visite` answers with a text screen instead of a 404.
- `npm run dev:node` and `npm run smoke:local` for local testing without workerd
  (see `server/dev/README.md`).
- Server lint, typecheck and tests pass; web lint, tests and build pass.

Still to do:

1. **Merge `main`** into `defi/terminal` (its newer commits only touch `web/`),
   then rerun the checks below.
2. **Push and open the PR**; Role A merges and deploys.
3. **Check the deployed site** with the commands in "Test from another
   machine", A. Until the deploy, the public URL still serves the previous
   root, whose lines exceed 80 columns.

Left to other roles, not blocking the défi:

- **Rooms page (Role B):** `/salles` in the browser does not mark lit rooms yet.
  The terminal panel already shows them.
- **Live refresh (Role A):** the site reads lit rooms when the page loads, so a
  curl POST appears in the browser after a reload, not instantly. Live updates
  would need polling in `web/src/shared/museum.tsx`.

## Checks before a PR

```sh
cd server && npm run lint && npm run typecheck && npm run test
cd ../web && npm run lint && npm run test && npm run build
```

## Preview the screens without a server

From `server/`:

```sh
node --experimental-strip-types src/terminal/preview.mjs /
node --experimental-strip-types src/terminal/preview.mjs /salles
node --experimental-strip-types src/terminal/preview.mjs /salle/climat
node --experimental-strip-types src/terminal/preview.mjs /expo/accord-de-paris
LIT_ROOM=climat node --experimental-strip-types src/terminal/preview.mjs /salle/climat
ORIGIN=https://musee-2046.quitaquota.workers.dev node --experimental-strip-types src/terminal/preview.mjs /
```

The preview reads `web/public/data/exhibits.json` with an in-memory lit-room
state. It exercises the renderer, not HTTP routing or KV. In Git Bash on
Windows, prefix with `MSYS_NO_PATHCONV=1` so `/` is not turned into a path.

## Test over HTTP on your machine

`wrangler dev` crashes in workerd on some Linux hosts, so use the Node dev
server. It runs the real Worker with `web/dist` as assets and an in-memory KV:
nothing reaches the deployed site or production KV.

```sh
cd web && npm run build
cd ../server && npm run dev:node        # http://127.0.0.1:8787
npm run smoke:local                     # in a second terminal
```

`smoke:local` runs every route with `curl -sL --max-time 10`, lights `climat`,
and checks that `/api/state` and the room page show it. If port 8787 is taken,
the server refuses to start: set `PORT=8790` and `BASE=http://127.0.0.1:8790`.

## Test from another machine

### A. The deployed site (any network)

Nothing to start. From any machine with curl:

```sh
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/salles
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/salle/climat
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/expo/accord-de-paris
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/visite
```

This is exactly what the jury sees, so it only shows this branch after the
deploy. The lighting POST changes the shared production state:

```sh
curl -X POST https://musee-2046.quitaquota.workers.dev/api/rooms/climat/light
```

On Windows, use `curl.exe` in PowerShell (`curl` there is another command).

### B. Your dev server, from another machine on the same network

On the machine with the repo, listen on every interface:

```sh
cd server
HOST=0.0.0.0 PORT=8787 npm run dev:node
```

Find its address (`ip -4 addr` on Linux, `ipconfig` on Windows), for example
`192.168.1.20`, and allow the port through the firewall:

- **Fedora:** `sudo firewall-cmd --add-port=8787/tcp` (until the next reboot;
  remove it with `--remove-port`).
- **Windows:** accept the firewall prompt for Node on *private* networks.

From the other machine:

```sh
B=http://192.168.1.20:8787
curl -sL --max-time 10 $B/
curl -sL --max-time 10 $B/salle/climat
curl -s  --max-time 10 -X POST $B/api/rooms/climat/light
curl -s  --max-time 10 $B/api/state           # {"litRooms":["climat"]}
curl -sL --max-time 10 $B/salle/climat        # now "☀ allumée"
```

The screens print commands with the address you used, so they can be copied as
they are. The browser at `http://192.168.1.20:8787/` shows the same lit rooms in
the terminal panel after a reload.

With a copy of the repo on the other machine, the smoke script runs the whole
check. It refuses to POST to an address that is not localhost unless you allow
it; this is safe here because the dev server's KV is local:

```sh
BASE=http://192.168.1.20:8787 ALLOW_REMOTE_WRITE=1 ROUNDS=3 bash server/dev/smoke.sh
```

Never set `ALLOW_REMOTE_WRITE=1` with the production URL as `BASE`.

### C. Your dev server over HTTPS, from anywhere

The jury command uses HTTPS. To try a local build with an HTTPS URL, put a
tunnel in front of the dev server, for example a Cloudflare quick tunnel (the
separate `cloudflared` binary, no account needed):

```sh
HOST=127.0.0.1 PORT=8787 npm run dev:node
cloudflared tunnel --url http://127.0.0.1:8787   # prints https://<name>.trycloudflare.com
```

Then, from any machine: `curl -sL --max-time 10 https://<name>.trycloudflare.com/`.
The dev server honours `X-Forwarded-Proto`, so the screens print `https://`
commands. While the tunnel runs, anyone with the URL can reach your dev server
and light its (local) rooms; stop it with Ctrl+C when you are done.
