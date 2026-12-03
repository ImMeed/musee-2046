# Terminal visit (`curl-moi ça`)

The same Cloudflare Worker serves browser HTML and terminal text. The terminal
renderer reads the museum's `data/exhibits.json` static asset. Additions and
room-lighting state must be connected to Role A's shared Store when it lands.

Jury commands (replace the origin with the deployed URL):

```sh
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/salles
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/salle/climat
curl -sL --max-time 10 https://musee-2046.quitaquota.workers.dev/expo/EXHIBIT_ID
curl -sL -X POST https://musee-2046.quitaquota.workers.dev/api/rooms/climat/light
```

The `EXHIBIT_ID` must be replaced with a real exhibit slug once the catalog is
available. The POST endpoint belongs to Role A; it must use the same state as
the web app. Run `npm run lint`, `npm run typecheck`, and `npm run test` in
`server/` before merging.

If local Wrangler crashes, preview the exact terminal renderer without
`workerd` from `server/`:

```sh
node --experimental-strip-types src/terminal/preview.mjs /
node --experimental-strip-types src/terminal/preview.mjs /salles
# check the 80-column layout with the production origin
ORIGIN=https://musee-2046.quitaquota.workers.dev node --experimental-strip-types src/terminal/preview.mjs /
```

In Git Bash on Windows, prefix with `MSYS_NO_PATHCONV=1` so `/` is not turned
into a Windows path.

## Opening screen

The root screen is a museum ticket, aller-retour 2026 ⇄ 2046. Its large
"2046" is printed sharp where the two years agree ("20") and fades into dust
where only the future was ("46"): the memory of 2046 is visibly going. Amber
is 2026, violet 2046, ash what is being forgotten. Colours are mid-tones so the
ticket reads on dark and light terminals; running text and commands keep the
terminal's own foreground and stay readable without colour. The numerals are
hand-set in `NUMERALS`; the hall panel (`web/src/defis/terminal/ticket.ts`)
draws the same ticket, and its test checks both stay in sync.

The room and exhibit previews need Role A's shared catalog file. This preview
does not test HTTP routing or shared KV state; run the jury commands against
the deployed Worker when it is ready.
