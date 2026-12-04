# Musée 2046 — `curl-moi ça` Implementation Roadmap

Role C · Branch: `defi/terminal`

## Goal

Make the Musée 2046 website usable through `curl`, using the same museum data and state as the browser application.

## 1. Confirm the workspace

- [x] Pull the latest `main` changes.
- [x] Confirm the branch is `defi/terminal`.
- [x] Confirm the current Worker entrypoint: `server/src/index.ts`.
- [ ] Ask Role A before changing shared types, API contracts or adding libraries.

## 2. Prepare local development

- [x] Install dependencies in `web/` and `server/`.
- [x] Build the frontend so `web/dist/` exists.
- [x] Start the Worker locally with Wrangler.
- [x] Confirm the browser still receives the React application.

```bash
cd web && npm run build
cd ../server && npm run dev
```

## 3. Build the terminal foundation

- [x] Create `server/src/terminal/`.
- [x] Add a `curl`/terminal request detector.
- [ ] Add reusable TypeScript helpers for:
  - [x] 80-column wrapping
  - [x] headings and rules
  - [x] tables
  - [x] ANSI colors
  - [x] navigation and error messages
- [x] Keep rendering functions independent from the Worker handler.

Suggested renderers:

```text
renderHome()
renderRooms()
renderRoom(roomId)
renderExhibit(exhibitId)
```

## 4. Pass the eliminatory root requirement

The jury command is:

```bash
curl -sL --max-time 10 https://our-site
```

- [x] Detect `curl` before `env.ASSETS.fetch(request)`.
- [x] Return `text/plain; charset=utf-8`.
- [x] Show the application name.
- [x] Explain the museum in three lines.
- [x] List the available commands/routes.
- [x] Return no HTML.
- [x] Keep every line within 80 columns.

Test locally:

```bash
curl -sL --max-time 10 http://localhost:8787/
```

## 5. Implement the terminal journey

- [x] `/` — welcome screen and command list.
- [x] `/salles` — renderer and route backed by the shared museum catalog.
- [x] `/salle/<roomId>` — renderer and route backed by the shared museum catalog.
- [x] `/expo/<exhibitId>` — renderer and route backed by the shared museum catalog.
- [x] Use real museum data, not permanent mock data.
- [x] Add clear copyable commands to every screen.
- [x] Handle invalid rooms and exhibits with readable terminal errors.

## 6. Implement the shared interaction

Use the agreed room-lighting action:

```bash
curl -X POST https://our-site/api/rooms/<roomId>/light
```

- [x] Connect to Role A's POST route in the Cloudflare Worker (Role A owns it).
- [x] Read/write shared state through `MUSEUM_KV`.
- [x] Return a useful terminal response after lighting a room.
- [x] Show lit rooms in `/salles` and `/salle/<roomId>`.
- [ ] Confirm the browser sees the same lit-room state.
- [ ] Handle invalid room IDs safely.

## 7. Add the défi panel to the museum

- [x] Create `web/src/defis/terminal/Panel.tsx`.
- [x] Add one entry to `web/src/defis/registry.ts`.
- [x] Show the exact `curl` commands visitors can copy.
- [x] Show a small terminal preview.
- [x] Make the panel work in the 480px drawer.
- [x] Support keyboard-only use.
- [x] Support full-screen mobile layout.

## 8. Add visual polish

- [x] Create a recognizable Musée 2046 terminal identity.
- [x] Add a clean ASCII museum map.
- [x] Use ANSI colors for hierarchy, status and navigation.
- [ ] Keep the output useful without relying on color.
- [ ] Use static polish before animation.
- [ ] Avoid emojis or wide characters that could break the 80-column layout.

## 9. Integrate with the team

- [x] Use the team’s shared museum data/API.
- [x] Remove temporary mock data.
- [x] Add the terminal panel to the hall registry.
- [ ] Confirm browser routes still work after Worker routing changes.
- [x] Add terminal README instructions explaining how the jury tests the défi.

## 10. Test against the rubric

- [ ] Test the exact root jury command.
- [ ] Test every terminal route with `curl -sL --max-time 10`.
- [ ] Test the room-lighting POST request.
- [ ] Confirm terminal output never contains HTML.
- [ ] Confirm `Content-Type` is `text/plain; charset=utf-8`.
- [ ] Check every line is at most 80 columns.
- [ ] Check UTF-8 output.
- [ ] Check response time is below 10 seconds.
- [ ] Test invalid paths, room IDs and exhibit IDs.
- [ ] Test the normal browser experience.

## 11. Run project checks

```bash
cd web
npm run lint
npm run test
npm run build

cd ../server
npm run lint
npm run typecheck
npm run test
```

## 12. Deploy and verify remotely

- [ ] Deploy the frontend build and Worker with Wrangler.
- [ ] Use always-on HTTPS hosting.
- [ ] Test the public URL from another network.
- [ ] Test redirects with `-L`.
- [ ] Test with `curl.exe` on Windows if needed.
- [ ] Keep the site online until the official results deadline.

```bash
cd server
npm run deploy
```

## 13. Freeze and present

- [ ] Fix critical bugs only after feature freeze.
- [ ] Prepare a short command sequence for the jury:

```bash
curl -sL https://our-site/
curl -sL https://our-site/salles
curl -sL https://our-site/salle/climat
curl -sL https://our-site/expo/example
curl -X POST https://our-site/api/rooms/climat/light
```

- [ ] Confirm the commands shown in the terminal are correct.
- [ ] Confirm the public URL works without local setup.
- [ ] Commit and push according to the team’s workflow.

## Definition of done

- [ ] Root `curl` response passes the eliminatory requirement.
- [ ] At least three terminal screens contain real museum content.
- [ ] Room lighting changes shared state.
- [ ] The change is visible in both terminal and browser.
- [ ] Terminal output is polished, readable and ≤80 columns.
- [ ] The hall panel works in drawer, mobile and keyboard-only modes.
- [ ] Web and Worker checks pass.
- [ ] The deployed HTTPS URL works remotely.
