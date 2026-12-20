# Spec: Networked Co-op Tank Game (working title: "Ironclad Grid")

> Status: **APPROVED (v4, 2026-12-19)**. Changes to scope or architecture update this spec first.
> The game is original: genre-inspired (top-down grid tanks, destructible walls, base defense), with no names, sprites, sounds, or level layouts taken from any existing game.

## Assumptions

1. Target is **modern desktop browsers** (Chrome, Firefox, Safari, latest 2 versions). Keyboard only; no mobile/touch in v1.
2. Server hardware is a **Raspberry Pi 5** running **64-bit Raspberry Pi OS** with Node.js 24 LTS installed. The same Pi also hosts **Jenkins** (configured separately, outside this project).
3. Players are on the **same LAN** as the Pi. No internet exposure and no persistent accounts. Each player picks a **name + secret** when joining. The pair exists only in server memory for the current session and is used only to reclaim a slot after a disconnect. Because LAN traffic uses plain `ws://` (no TLS), the secret is a convenience, not real security.
4. **One game session at a time** per server (max 2 players). New players join only in the lobby, before the game starts. Once the game is running, the only joins accepted are **rejoins** whose name + secret match a disconnected player. Everything else gets a "game in progress / server full" message.
5. The Pi's Node process serves **both** the built client (static files) and the WebSocket endpoint on **one port (default 8000)**.
6. Game simulation is **pure TypeScript with no Phaser dependency**, shared between server and client. Phaser is used on the client **only for rendering, input, and audio**.
7. Networking model: **authoritative server + snapshot interpolation** on the client. No client-side prediction in v1, since LAN latency (<10 ms) makes it unnecessary.
8. All art is **generated programmatically or hand-made** (simple pixel/vector shapes). Audio is optional and also original.

## Objective

A **portfolio-quality**, browser-based, top-down tank game where **1–2 players cooperate over the LAN** to defend their base against waves of AI-controlled enemy tanks. The authoritative game server runs on a Raspberry Pi.

It shows: clean, layered architecture (shared deterministic sim / server / client), real-time networking, thorough automated testing, and a reproducible deploy to small hardware.

### User stories

- **As the first player (host)**, I open `http://<pi-host>:8000`, enter my **name and secret**, press "Join", and choose the **mode** (1 player or 2 players) and **lives** (3, 5, or unlimited).
- **As the host in 1-player mode**, the game starts as soon as I confirm the settings.
- **As the host in 2-player mode**, I see a "Waiting for Player 2…" screen. The game starts only when the second player has joined.
- **As the second player**, I open the same URL while the host is waiting, enter my name and secret, press "Join", see the host's settings (read-only), and the game starts for both of us at the same moment.
- **As a player**, I drive my tank with the arrow keys or WASD and fire with Space. Tanks move on a grid-aligned map.
- **As two players**, we see each other's tanks, bullets, and the same enemies in real time, and we share the goal of protecting the base.
- **As a player**, I shoot brick walls to destroy them. Steel walls block bullets. Water blocks tanks but not bullets. Bushes hide tanks visually.
- **As a player**, I clear a level by destroying all enemy tanks in its wave list, then advance to the next level.
- **As a player**, I lose when the base is destroyed or when every player has run out of lives. With unlimited lives, only the base being destroyed ends the game. I then see a Game Over screen with the score, and "Play again" returns everyone to the lobby.
- **As a player with a photo on the server**, I choose the **"Photo" skin** on the Join screen. My tank is then drawn with my photo from `user_photo/<my name>.png` instead of the default tank sprite. The option is enabled only when a photo matching my typed name exists; otherwise only "Classic" is available.
- **As a player who lost connection mid-game**, I reopen the page and enter the **same name and secret**. I get my slot back, with my score and remaining lives, and respawn at my spawn point. Meanwhile, the other player kept playing.
- **As a player**, I hear original synthesized sound effects for all key moments (see the Sound effects list).
- **As the operator**, I deploy to the Pi with one command, and the server restarts automatically on crash or reboot (systemd).
- **As the operator**, when a release is ready I create a branch `release/R-{mm}-{dd}-{number}` (helper script provided). In Jenkins, I click "Build with Parameters", choose from a **list that shows only release branches**, and a green build deploys that release to the Pi.

### Game session lifecycle (server state machine)

```
            first join               mode=1P confirmed
 EMPTY ───────────────► LOBBY ──────────────────────────► PLAYING
   ▲                     │  mode=2P confirmed               ▲  │
   │                     ▼                                  │  │ base destroyed /
   │               WAITING_FOR_P2 ── second join ───────────┘  │ all lives lost
   │                     │                                     ▼
   └── all players disconnect (any state) ◄──────────────── GAME_OVER ── "Play again" ──► LOBBY
```

- **Settings** (chosen by the host in LOBBY): `mode: 1 | 2`, `lives: 3 | 5 | 'unlimited'`. Lives are **per player**.
- Joins are accepted only in `EMPTY` (becomes host) and `WAITING_FOR_P2` (becomes P2). Joins in any other state are rejected.
- If the host disconnects in `LOBBY` or `WAITING_FOR_P2`, the session resets to `EMPTY`, and a waiting P2 is told and returned to the join screen.
- If a player disconnects during `PLAYING`, their tank is removed from the map. Their **slot is reserved**, with name, secret, score, and remaining lives kept, and the game **continues for the other player**. The connected player sees a "P2 disconnected, waiting to rejoin…" indicator.
- **Rejoin:** during `PLAYING`, a `join` whose name and secret match a reserved slot takes that slot back. The tank respawns at its spawn point, and the disconnect costs no life. A matching name with the wrong secret is rejected (`bad_credentials`). Comparison is constant-time.
- If **all** players are disconnected during `PLAYING`, the sim **pauses** and the reserved slots are held for `REJOIN_TIMEOUT` (default **3 min**, env-configurable). This also covers 1P mode: a dropped solo player can rejoin the paused game within the timeout. The first player to rejoin resumes the game. If nobody rejoins before the timeout, the session resets to `EMPTY`.
- Outside `PLAYING`, if all players disconnect, the session resets to `EMPTY`.
- **"Play again"** can be pressed by either player in `GAME_OVER`. It returns both players to `LOBBY`, and the host keeps the host role and the right to configure.
- **Identity rules:** name is 1–16 characters `[A-Za-z0-9 _-]`, secret is 4–32 characters. P2's name must differ from P1's (case-insensitive). Secrets are never logged, never echoed in snapshots, and never persisted to disk.

### Gameplay & playfield (classic arcade grid-tank style, original content)

The game **plays** like a mid-80s arcade grid-tank game, but every asset and level is original (see Boundaries):

- **Arena:** a 13×13 grid of **blocks** (each block is 2×2 cells, so the world is 26×26 cells). Black background. A side panel on the right shows the enemy reserve icons, each player's lives, and the stage number.
- **Layout conventions:** 3 enemy spawn points along the top edge (left, center, right). The **base** sits at bottom-center, ringed by brick. The two player spawns are at the bottom, left and right of the base.
- **Bricks** are destroyed per cell, so a single shot chips half a block. **Steel** is indestructible in v1.
- **Stage flow:** a "STAGE N" intro card, then 20 enemies per stage, with at most 4 on the field at once. Enemies appear with a short spawn "sparkle" before materialising. Players get a brief spawn shield.
- **Enemy roster** (original names and art, genre-standard roles):

| Type       | Speed  | Bullet | Hits                           | Score |
| ---------- | ------ | ------ | ------------------------------ | ----- |
| Scout      | fast   | normal | 1                              | 200   |
| Trooper    | normal | normal | 1                              | 100   |
| Gunner     | normal | fast   | 1                              | 300   |
| Juggernaut | slow   | normal | 4 (tint shows remaining armor) | 400   |

- Each stage's wave list sets the mix and order of enemy types. Later stages carry more Gunners and Juggernauts.
- **Victory:** clearing stage 3 shows a Victory screen with the final score, and "Play again" goes back to the lobby.

### v1 scope

| In scope                                                                            | Out of scope (v1)                                 |
| ----------------------------------------------------------------------------------- | ------------------------------------------------- |
| 1–2 player LAN co-op, lobby with mode + lives selection                             | PvP mode, >2 players, multiple rooms              |
| Server-side enemy AI waves                                                          | Power-ups                                         |
| Tiles: brick, steel, water, bush, empty, base                                       | Level editor                                      |
| **3+ original levels** as JSON                                                      | Internet play, accounts, auth                     |
| Lives, score, level progression, game over                                          | Client-side prediction                            |
| Synthesized SFX (full list below); rejoin with name + secret; per-player photo skin | New players joining mid-game; persistent accounts |
| Simple original sprites                                                             | Mobile/touch controls, gamepad, music             |

### Photo skin

- **Storage:** PNG files in a `user_photo/` folder on the server, named after the player: name `Roma` → `user_photo/Roma.png`. If there's no exact match, the server falls back to a **case-insensitive** match (`roma.png`). Location is set by `USER_PHOTO_DIR`, defaulting to `./user_photo` in dev and `${DEPLOY_DIR}/user_photo` on the Pi.
- **Not in git:** `user_photo/` is ignored except for a `.gitkeep` and a `README.md` explaining the naming. Deploys never overwrite or delete the folder on the Pi.
- **Lookup endpoint:** `GET /user-photo/:name` returns the PNG, or `404`. The server never joins the name into a path: it lists the directory and matches file names. It serves only files that have a PNG signature and are ≤ 2 MB, with `Content-Type: image/png` and `Cache-Control: no-cache` so a replaced photo shows up on the next game. `HEAD` is supported, and the Join screen uses it (debounced as the name is typed) to enable the "Photo" option.
- **Selection:** a per-player choice on the Join screen (`skin: 'classic' | 'photo'`), sent in `join`. The server is authoritative: if `photo` is requested but no matching file exists, it falls back to `classic`, tells the player why, and broadcasts the **resolved** skin in `lobbyState.players[].skin`. On rejoin, the skin is chosen again.
- **Rendering (player tanks only):** the photo is center-cropped to a square, masked to a circle, and kept **upright** so faces are never rotated or upside down. A barrel drawn on the facing side shows direction, and a P1/P2-colored ring shows the owner. The spawn shield and explosion effects draw over it as usual. Enemies always use the default sprites.
- **Privacy note:** anyone on the LAN who knows a name can fetch that photo. This is acceptable for a home-LAN game, and the README in `user_photo/` says so.

### Sound effects (all synthesized, original)

Player fire · bullet hits steel/edge (clank) · brick hit · enemy destroyed · Juggernaut armor hit (no kill) · player destroyed · base destroyed · enemy spawn sparkle · player spawn · player engine hum (loop while moving) · enemy engine hum (quieter) · stage start jingle · stage clear jingle · game over jingle · victory jingle · extra-life/rejoin chime · partner disconnected alert · menu move / menu confirm.

## Tech Stack

| Layer                  | Choice                                                                                                                           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Language               | TypeScript (strict mode), ES modules                                                                                             |
| Runtime                | Node.js 24 LTS (dev machine + Pi)                                                                                                |
| Monorepo               | npm workspaces                                                                                                                   |
| Client                 | Phaser 3 (latest 3.x), Vite (latest stable)                                                                                      |
| Server                 | Node `http` + `ws` (WebSocket), no web framework                                                                                 |
| Shared                 | Pure TS game simulation + protocol types, zero runtime deps                                                                      |
| Message validation     | Hand-written type guards in `shared/protocol` (no schema lib in v1)                                                              |
| Unit/integration tests | Vitest + `@vitest/coverage-v8`                                                                                                   |
| E2E tests              | Playwright (Chromium)                                                                                                            |
| Lint/format            | ESLint (typescript-eslint) + Prettier                                                                                            |
| Audio                  | Web Audio API, sound effects synthesized at load time and registered with Phaser (no audio files from elsewhere)                 |
| CI                     | Jenkins on the same Pi, declarative `Jenkinsfile` in the repo (Jenkins itself is set up outside this project)                    |
| Deploy                 | systemd unit on the Pi. `deploy.sh` copies locally when run by Jenkins on the Pi, or uses `rsync` over SSH when `PI_HOST` is set |

Exact versions are pinned in `package-lock.json` when the project is scaffolded.

## Commands

```bash
# Install (root, all workspaces)
npm install

# Dev: server on :8000 with watch, plus Vite dev server on :5173 proxying /ws to :8000
npm run dev

# Type-check every workspace
npm run typecheck            # tsc -b

# Lint and format
npm run lint                 # eslint . --max-warnings 0
npm run lint:fix             # eslint . --fix
npm run format               # prettier --write .

# Tests
npm test                     # vitest run (all workspaces)
npm run test:watch           # vitest
npm run test:coverage        # vitest run --coverage
npm run test:e2e             # playwright test (builds, starts the server, runs 2 browser contexts)

# Build: client to packages/client/dist, server to packages/server/dist
npm run build

# Run the production build locally
npm start                    # node packages/server/dist/main.js  (serves client + ws on PORT=8000)

# Release: create the next release/R-{mm}-{dd}-{n} branch from main (add -- --push to push it)
npm run release:branch

# Deploy
npm run deploy               # PI_HOST unset: install into DEPLOY_DIR on this machine (used by Jenkins on the Pi)
                             # PI_HOST=pi@<host>: build, rsync, npm ci --omit=dev on the Pi
                             # both end with: sudo systemctl restart ironclad
```

## Project Structure

```
/
├── SPEC.md                     → This document (the source of truth)
├── tasks/                      → plan.md, todo.md (planning phase output)
├── package.json                → Workspaces root + scripts
├── tsconfig.base.json          → Shared strict TS config
├── packages/
│   ├── shared/                 → Pure TS, no DOM, no Node APIs, no Phaser
│   │   ├── src/sim/            → Deterministic game simulation (world, tanks, bullets, collisions, AI)
│   │   ├── src/levels/         → Level JSON files + loader/validator
│   │   ├── src/protocol/       → Client↔server message types + type guards
│   │   └── test/               → Vitest unit tests for sim, levels, protocol
│   ├── server/                 → Node: http static server + ws + game loop
│   │   ├── src/
│   │   │   ├── main.ts         → Entry point (reads env: PORT, LOG_LEVEL)
│   │   │   ├── gameLoop.ts     → Fixed-tick loop driving shared sim
│   │   │   ├── session.ts      → Lobby state machine, player slots, settings, broadcast
│   │   │   ├── http.ts         → Static file serving of client dist, /health
│   │   │   └── userPhotos.ts   → user_photo lookup (directory match, PNG check, size cap)
│   │   └── test/               → Integration tests (real ws clients against an in-process server)
│   └── client/                 → Phaser 3 + Vite
│       ├── src/
│       │   ├── scenes/         → Phaser: Boot (backdrop), Game (arena + side panel)
│       │   ├── ui/             → HTML menu screens over the canvas: Join, host setup, waiting, lobby, game over
│       │   ├── state/          → Pure client state reducer (server messages → screen)
│       │   ├── audio/          → Synthesized SFX (Web Audio)
│       │   ├── net/            → WebSocket client, snapshot buffer, interpolation
│       │   ├── render/         → Sprite/texture generation (original art)
│       │   └── input/          → Keyboard → input messages
│       └── test/               → Vitest unit tests for net/interpolation and input mapping
├── e2e/                        → Playwright specs (1P start, 2P lobby + start, gameplay smoke)
├── Jenkinsfile                 → CI/CD pipeline (declarative)
├── user_photo/                 → Player photos `<name>.png` (git-ignored; only .gitkeep + README.md committed)
├── scripts/
│   └── create-release-branch.sh → Computes and creates the next release/R-{mm}-{dd}-{n} branch
└── deploy/
    ├── ironclad.service        → systemd unit
    └── deploy.sh               → Local copy (Jenkins) or rsync + remote restart
```

### Architecture

```
Browser (Phaser)                     Raspberry Pi (Node)
┌──────────────────────┐   ws       ┌──────────────────────────────┐
│ input → InputMsg ────┼──────────► │ session → sim.applyInput()   │
│                      │            │ gameLoop @ 30 Hz: sim.step() │
│ render ← interpolate │ ◄──────────┼─ Snapshot @ 20 Hz            │
└──────────────────────┘            └──────────────────────────────┘
            ▲                                    ▲
            └────────── packages/shared ─────────┘
                 (sim types, protocol, levels)
```

- **Sim tick:** fixed 30 Hz on the server. `step(state, inputs, dtMs)` is deterministic for a given seed.
- **Snapshots:** full world state at 20 Hz. The map is small (26×26 tiles), so v1 sends no deltas. Tile changes go in the snapshot as a compact array.
- **Client:** renders about 100 ms behind the latest snapshot and interpolates tank and bullet positions.
- **Input:** the client sends `{ type: "input", seq, dir, fire }` only when it changes. The server keeps the latest input per player.
- **Lobby messages:** `join { name, secret, skin }`, `configure { mode, lives }` (host only, in LOBBY), and `playAgain` from the client. `lobbyState { phase, you: 'P1'|'P2', settings, players: [{ slot, name, connected, skin }] }`, `rejected { reason: 'full' | 'in_progress' | 'bad_credentials' | 'name_taken' | 'invalid' }`, `gameStart`, and `gameOver { score }` from the server.

## Code Style

- TypeScript `strict: true`, `noUncheckedIndexedAccess: true`. No `any`. Use `unknown` plus type guards at trust boundaries (network input).
- **Sim code is functional and pure:** state in, new state or events out. No `Date.now()`, no `Math.random()`: time is passed in and randomness comes from a seeded PRNG in the state.
- Naming: `camelCase` for functions and variables, `PascalCase` for types and classes, `SCREAMING_SNAKE` for constants, `kebab-case` or `camelCase.ts` filenames, consistent per package.
- Discriminated unions for messages and entities. Exhaustive `switch` with a `never` check.
- Prettier defaults with `printWidth: 100` and single quotes.
- No default exports.

```ts
// packages/shared/src/protocol/messages.ts
export type Lives = 3 | 5 | 'unlimited';

export type ClientMessage =
  | { type: 'join'; name: string; secret: string; skin: 'classic' | 'photo' }
  | { type: 'configure'; mode: 1 | 2; lives: Lives }
  | { type: 'input'; seq: number; dir: Direction | null; fire: boolean }
  | { type: 'playAgain' };

export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'object' || raw === null || !('type' in raw)) return null;
  switch (raw.type) {
    case 'join':
      return isJoin(raw) ? raw : null;
    case 'configure':
      return isConfigure(raw) ? raw : null;
    case 'input':
      return isInput(raw) ? raw : null;
    default:
      return null;
  }
}

// packages/shared/src/sim/step.ts
export function step(state: WorldState, inputs: PlayerInputs, dtMs: number): StepResult {
  const moved = moveTanks(state, inputs, dtMs);
  const fired = spawnBullets(moved, inputs);
  const { state: next, events } = resolveCollisions(advanceBullets(fired, dtMs));
  return { state: runEnemyAi(next), events };
}
```

## Testing Strategy

| Level         | Tool               | Location                    | What it covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------- | ------------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit          | Vitest             | `packages/shared/test`      | Lives rules (3/5/unlimited, unlimited never triggers game over from lives), movement and grid alignment, collisions (tank/tile, bullet/tile, bullet/tank, bullet/bullet), brick destruction, steel/water/bush rules, base destruction → game over, lives and respawn, wave spawning, enemy AI decisions with a seeded PRNG, level loading and validation, protocol guards (malformed input rejected)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Unit          | Vitest             | `packages/client/test`      | Snapshot buffer and interpolation math, keyboard → input message mapping, lobby UI state from `lobbyState`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Integration   | Vitest + real `ws` | `packages/server/test`      | Full lobby state machine: first join becomes host, only the host may configure, 1P starts at once, 2P waits and starts on the second join, new joins during PLAYING are rejected, rejoin with matching name + secret restores slot/score/lives, wrong secret → `bad_credentials`, duplicate name → `name_taken`, all-disconnected (including 1P) pauses the sim, a rejoin within `REJOIN_TIMEOUT` resumes it, and it resets after the timeout (fake timers), secrets never appear in outgoing messages, a photo skin request without a file resolves to classic, `GET/HEAD /user-photo/:name` returns 200/404 correctly, matches case-insensitively, rejects non-PNG and oversized files, and is traversal-safe (`..%2F`, encoded slashes, absolute paths), host leaving the lobby resets the session, P2 leaving mid-game leaves P1 playing, play-again returns to LOBBY. Also: 3rd join rejected, inputs affect broadcast snapshots, a disconnect outside PLAYING frees the slot, malformed or oversized messages are dropped without crashing |
| E2E           | Playwright         | `e2e/`                      | (a) 1P: join, pick 1P + 3 lives, game starts. (b) 2P: host picks 2P + 5 lives and sees "waiting", the second context joins, both start, both tanks are visible in each client, and one player shoots a brick that the other client sees removed. (c) Rejoin: P2's page is closed mid-game, P1 keeps playing, and P2 reopens with the same name + secret and is back in the game. (d) Photo skin: with `USER_PHOTO_DIR=e2e/fixtures/user_photo` (a generated test image), a player named after the fixture can pick "Photo" and their tank renders with it, while a non-matching name only gets "Classic"                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Perf (manual) | script             | `packages/server/test/perf` | Sim tick of 2 players + max enemies stays well under the 33 ms budget (target <5 ms on the Pi)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

- **TDD for `shared/sim`**: write the failing test first for every rule.
- **Coverage gates:** `shared` ≥ 90% lines/branches, `server` ≥ 80%. `client` has no hard gate, but its `net/` code must be covered.
- **CI:** Jenkins runs the same commands as local development (see `Jenkinsfile` below), so a local green run predicts a CI green run.
- Tests are deterministic: no real timers in sim tests (pass `dtMs` explicitly), fixed seeds, and no sleeps in integration tests (await messages).

## Release Branching & CI (Jenkinsfile)

### Branching model

- `main`: day-to-day development. Every task commit lands here (locally; pushing only when asked).
- **Release branches** are cut from `main` when a release is ready:
  `release/R-{mm}-{dd}-{number}`, for example `release/R-12-19-0`, then `release/R-12-19-1` for a second release on the same day.
  - `mm`, `dd`: zero-padded month and day of creation.
  - `number`: a per-day sequence **starting at 0** (it resets each day), computed from existing local and remote branches.
  - Validation regex: `^release/R-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])-(0|[1-9][0-9]*)$`
- Helper: `npm run release:branch` → `scripts/create-release-branch.sh`. It fetches, computes the next name, creates the branch from `origin/main` (or local `main` if there is no remote), and prints it. It pushes only with `--push`.
- Fixes to a release are committed to `main` and released by cutting a new release branch. Release branches are never merged back.

### Jenkins job

The repo includes only a **declarative `Jenkinsfile`**. Installing and configuring Jenkins happens **outside this project** and is documented as prerequisites in a header comment in the `Jenkinsfile`.

- Job type: a **parameterized Pipeline job** ("Pipeline script from SCM") that builds **only release branches**. There are no automatic builds of `main` or feature branches.
- Branch choice: the `Jenkinsfile` declares a `gitParameter` named `RELEASE_BRANCH` (type `PT_BRANCH`, `branchFilter: 'origin/(release/R-.*)'`, sorted newest first). "Build with Parameters" then shows a dropdown with **only release branches**.
  - This needs the **Git Parameter plugin** on Jenkins (external prerequisite).
  - Jenkins learns declared parameters from the first run, so the first build after creating the job is a parameter-registration run and is expected to stop early.
- Safety net: stage 1 rejects any `RELEASE_BRANCH` that does not match the validation regex, even if the dropdown is bypassed (CLI/API trigger).

Pipeline stages (agent: the Pi itself, Linux ARM64):

| #   | Stage              | Command                                                                                                                    | When                                  |
| --- | ------------------ | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| 1   | Validate           | Check `RELEASE_BRANCH` against the regex, and fail fast if it doesn't match                                                | always                                |
| 2   | Checkout           | `checkout` of `RELEASE_BRANCH`                                                                                             | always                                |
| 3   | Install            | `npm ci` + `npx playwright install chromium`                                                                               | always                                |
| 4   | Typecheck          | `npm run typecheck`                                                                                                        | always                                |
| 5   | Lint               | `npm run lint` + `npm run format:check`                                                                                    | always                                |
| 6   | Unit + integration | `npm run test:coverage` (JUnit → `reports/`, coverage archived) + `npm run test:scripts` (deploy and release-script tests) | always                                |
| 7   | Build              | `npm run build` (the release name is embedded in the client footer and the server `/health` response)                      | always                                |
| 8   | E2E                | `npx playwright test` on `E2E_PORT=8099` (no rebuild), so it never clashes with the live game on 8000                      | always                                |
| 9   | Deploy             | `npm run deploy` (local mode, `PI_HOST` unset)                                                                             | only after every stage above is green |

- The build display name is set to the release branch, e.g. `#14 R-12-19-0`.
- Post actions: archive the Playwright report and coverage, and clean the workspace.
- Prerequisites, set up outside the project: the Git Parameter plugin; Node 24 on the agent; Playwright system deps for Chromium on arm64; a sudoers entry that lets the `jenkins` user run `systemctl restart ironclad` only; `DEPLOY_DIR` (default `/opt/ironclad`) writable by `jenkins`.

## Boundaries

**Always**

- Run `npm run typecheck && npm run lint && npm test` before each commit, and only commit when they are green.
- **Git: one commit per completed task** from `tasks/todo.md`, using Conventional Commit messages (`feat(sim): …`, `test(server): …`).
- Keep `packages/shared` free of DOM, Node, and Phaser imports.
- Validate every incoming WebSocket message with the protocol guards. Never trust client state; clients send only intent.
- Update this spec first when scope or architecture decisions change.

**Ask first**

- Adding any dependency beyond the tech-stack table.
- Changing the network protocol shape after it's been implemented, or the tick or snapshot rates.
- Anything I run on the Pi myself (deploy, systemd changes, opening ports). Jenkins running the committed pipeline is fine.
- Changing the `Jenkinsfile` stages or the deploy stage condition.
- Expanding v1 scope (power-ups, editor, PvP, internet play, persistent accounts).
- Creating or pushing release branches. The helper script exists for you to run.

**Never**

- Use names, sprites, sounds, music, fonts, logos/emblems, or level layouts from existing commercial games, including the 1985 arcade game this genre comes from. Matching genre **mechanics and structure** is fine, but copying **content or look** is not.
- Commit anything from `user_photo/` other than `.gitkeep` and `README.md`. Real user photos never enter git.
- Commit secrets, SSH keys, or hostnames/IPs of the user's private network (use the `PI_HOST` env var).
- Delete or skip failing tests to get a green build without approval.
- Put game rules in the client: the server is authoritative.
- Push to a remote or create a GitHub repo without being asked.
- Change the Jenkins server's configuration. Only the `Jenkinsfile` is in scope.
- Log, persist, or send player secrets to any client.

## Success Criteria

1. `npm install && npm run build && npm test && npm run test:e2e` all pass on a clean checkout.
2. Coverage: `shared` ≥ 90% lines/branches, `server` ≥ 80% lines.
3. On the Raspberry Pi 5, `npm run deploy` gets the game running. `systemctl status` shows it active, and it survives a reboot.
4. Lobby flow works as specified. 1P starts immediately. In 2P, the host waits and the game starts only when P2 joins. New joiners during a game are rejected, while rejoin with a matching name + secret works and the other player keeps playing meanwhile. Lives are configurable to 3, 5, or unlimited.
5. Two browsers on different LAN machines can join the same game, and each sees the other's tank move with no visible stutter at 60 FPS rendering.
6. The server sim tick stays under **5 ms average** on the Pi with 2 players and the maximum on-screen enemies (4 at a time, 20 per level).
7. **3 original levels** are playable end-to-end: clearing a wave advances the level, and the base being destroyed or all lives lost shows Game Over with the score.
8. Sending malformed JSON, unknown message types, or messages over 1 KB never crashes the server (covered by integration tests).
9. Pi server RSS memory is under 150 MB after a 30-minute session.
10. Every sound in the Sound effects list plays on its event, and the mute toggle works.
11. Photo skin: a player whose name matches `user_photo/<name>.png` can select "Photo" and both clients render that player's tank with the upright, ring-bordered photo. Other names fall back to Classic, and deploys leave `user_photo/` on the Pi untouched.
12. The `Jenkinsfile` passes Jenkins' declarative linter. On a configured Jenkins, "Build with Parameters" lists only `release/R-*` branches, a selected release runs all stages green and deploys, and a non-matching branch name fails the Validate stage.
13. `npm run release:branch` produces correctly named, correctly numbered branches: the first of the day is `-0`, and later ones count up, ignoring other days (covered by a test script against a temp git repo).

## Decisions Log

| #   | Question              | Decision                                                                                                                                                           |
| --- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Title                 | "Ironclad Grid" (working title)                                                                                                                                    |
| 2   | Pi model              | Raspberry Pi 5, 64-bit OS                                                                                                                                          |
| 3   | Joining               | Only in the lobby before start. The host picks 1P/2P. 2P waits for the second player                                                                               |
| 4   | Lives                 | Host chooses 3, 5, or unlimited, per player                                                                                                                        |
| 5   | Audio                 | Yes, simple synthesized SFX                                                                                                                                        |
| 6   | CI                    | Jenkins on the same Pi. This project ships only the `Jenkinsfile`                                                                                                  |
| 7   | Disconnect mid-game   | The game continues for the remaining player. The dropped player rejoins with a matching name + secret                                                              |
| 8   | Play again            | Either player. Back to the lobby, and the host keeps the host role                                                                                                 |
| 9   | Releases              | `release/R-{mm}-{dd}-{number}` branches cut from `main`. Jenkins builds and deploys only a release branch picked from a filtered dropdown                          |
| 10  | All disconnected      | The sim pauses and slots are held for 3 min, then the session resets. This applies to 1P too                                                                       |
| 11  | Release number        | Per-day counter starting at 0: `R-12-19-0`, `R-12-19-1`, …                                                                                                         |
| 12  | After the last stage  | Victory screen, then "Play again" back to the lobby                                                                                                                |
| 13  | Gameplay style        | Classic mid-80s arcade grid-tank structure (13×13 block arena, top spawns, ringed base, 4 enemy roles, 20 per stage), with original art, names, levels, and sounds |
| 14  | Sound effects         | Extended list (see Sound effects)                                                                                                                                  |
| 15  | Photo skin activation | Per-player "Classic / Photo" choice on Join, enabled only when `user_photo/<name>.png` exists                                                                      |
| 16  | Photo skin rendering  | Upright circular photo + barrel + P1/P2 ring, never rotated                                                                                                        |
| 17  | Photo skin scope      | Player tanks only, enemies keep default sprites                                                                                                                    |
| 18  | Default port          | 8000 (changed from 8080 on 2026-12-20); E2E stays on 8099                                                                                                          |

## Open Questions

None. All questions are resolved (see the Decisions Log).
