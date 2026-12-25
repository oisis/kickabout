# Architecture

[Polska wersja](pl/architecture.md)

Kickabout runs as two services, each with its own Docker image:

| Service | Source | Image | What it does |
|---|---|---|---|
| API | `server/` | `ghcr.io/oisis/kickabout-api` | accounts and clubs (`/api/...`, SQLite in `/data`), online matches (WebSocket) |
| Website | `web/` and the game from `src/` | `ghcr.io/oisis/kickabout-web` | nginx with the home page, account pages and the game at `/play/`; passes `/api/` and `/ws` on to the API (`API_UPSTREAM`) |

## The simulation

`src/sim.ts` holds all the match logic. Its state contains only integers, one step is 1/60 s, and the random generator has a seed. `step(state, [input0, input1])` is the only function that changes the state, so the same inputs give the same match on every device.

Three features depend on this:

- Online, only the players' inputs travel over the network. The devices compare checksums of the state every 2 s, and the server ends the match if they differ.
- The server simulates online matches from the same inputs, for the fan zone and for prize money.
- Highlights and paid matches against the computer are stored as inputs and replayed.

A change to the simulation must therefore stay deterministic, and it needs a new `SIM_VERSION` when it changes the outcome of a match. The number is 5 since version 3.0.0. The server refuses clients with another number, and highlights recorded with another number cannot be played.

## Source files

| Files | Contents |
|---|---|
| `src/sim.ts` | match simulation |
| `src/ai.ts` | the computer player; it returns the same input word as a human player, substitutions included |
| `src/match.ts` | runs a match locally or online, records inputs, plays sounds |
| `src/render.ts` | draws the match on the canvas: pitch, crowd, players, scoreboard and touch buttons; reads the state and never changes it |
| `src/art.ts` | SVG icons, the logo and the shirts used in the menus |
| `public/fonts/` | the Saira font, stored locally so that it works offline |
| `src/input.ts` | touch, keyboard and gamepad |
| `src/competition.ts`, `src/career.ts` | rules of competitions and the career |
| `src/economy.ts` | club prices and prize money, shared with the server |
| `src/screens.ts`, `src/compScreens.ts`, `src/careerScreens.ts`, `src/clubScreens.ts`, `src/editors.ts` | menus in HTML |
| `src/net.ts`, `src/api.ts`, `src/voice.ts` | online matches, accounts, voice chat |
| `src/lang.ts` | translations |
| `server/server.ts` | HTTP and WebSocket entry point, pairing players, online matches |
| `server/live.ts` | fan zone |
| `server/accounts.ts`, `server/admin.ts` | accounts, admin panel |
| `server/clubs.ts` | clubs, transfers, prize money |
| `server/metrics.ts`, `server/voice.ts` | metrics, voice chat signalling |

## Saved games

Competitions, careers and settings are JSON in the browser's `localStorage` under `kickabout.*`. Competitions and highlights can be exported to a file in the browser. Saves from the game's old name (`kopanka.*`) are carried over.

## Offline

A service worker (`public/sw.js`) stores the browser game during the first visit, with its fonts, so matches against the computer work without a connection. Sounds are stored when they are first played. It never stores answers from the API.
