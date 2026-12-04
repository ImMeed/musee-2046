# `curl-moi ça` terminal client

The Cloudflare Worker serves the same museum to browsers and terminal clients.
It reads the shared catalog and lit-room state through `Store`.

## Preview locally without Wrangler

From `server/`:

```sh
node --experimental-strip-types src/terminal/preview.mjs /
node --experimental-strip-types src/terminal/preview.mjs /salles
node --experimental-strip-types src/terminal/preview.mjs /salle/climat
node --experimental-strip-types src/terminal/preview.mjs /expo/accord-de-paris
LIT_ROOM=climat node --experimental-strip-types src/terminal/preview.mjs /salle/climat
```

Set `ORIGIN` to change the host shown in generated commands:

```sh
ORIGIN=https://musee-2046.quitaquota.workers.dev node --experimental-strip-types src/terminal/preview.mjs /
```

The preview reads `web/public/data/exhibits.json` and uses an in-memory lit-room
state. It exercises the renderer, not HTTP routing or Cloudflare KV.

To test the real routes over HTTP with curl, including the lighting POST, when
`wrangler dev` is unstable: `npm run dev:node`, then `npm run smoke:local`
(see `server/dev/README.md`).

## Jury commands

```sh
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/salles
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/salle/climat
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/expo/accord-de-paris
curl -X POST https://musee-2046.quitaquota.workers.dev/api/rooms/climat/light
```

Terminal responses are UTF-8 plain text, fit within 80 columns, and include no
HTML. Run server lint, typecheck, and tests before merging changes.
