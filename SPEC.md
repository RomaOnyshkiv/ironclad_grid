# Spec: Networked Co-op Tank Game (working title: "Ironclad Grid")

> Status: **DRAFT, awaiting review**. Nothing gets built until this spec is approved.
> The game is original: genre-inspired (top-down grid tanks, destructible walls, base defense), with no names, sprites, sounds, or level layouts taken from any existing game.

## Assumptions

1. Target is **modern desktop browsers** (Chrome, Firefox, Safari, latest 2 versions). Keyboard only; no mobile/touch in v1.
2. Server hardware is a **Raspberry Pi 4 or 5 (≥2 GB RAM)** running **64-bit Raspberry Pi OS** with Node.js 24 LTS installed.
3. Players are on the **same LAN** as the Pi. No internet exposure, no accounts, no authentication.
4. **One game session at a time** per server (max 2 players). A third connection gets a "server full" message.
5. The Pi's Node process serves **both** the built client (static files) and the WebSocket endpoint on **one port (default 8080)**.
6. Game simulation is **pure TypeScript with no Phaser dependency**, shared between server and client. Phaser is used on the client **only for rendering, input, and audio**.
7. Networking model: **authoritative server + snapshot interpolation** on the client. No client-side prediction in v1, since LAN latency (<10 ms) makes it unnecessary.
8. All art is **generated programmatically or hand-made** (simple pixel/vector shapes). Audio is optional and also original.

## Objective

A **portfolio-quality**, browser-based, top-down tank game where **1–2 players cooperate over the LAN** to defend their base against waves of AI-controlled enemy tanks. The authoritative game server runs on a Raspberry Pi.

It shows: clean, layered architecture (shared deterministic sim / server / client), real-time networking, thorough automated testing, and a reproducible deploy to small hardware.

### User stories

- **As a player**, I open `http://<pi-host>:8080` in my browser, press "Join", and spawn as Player 1 or Player 2 in the current game.
- **As a player**, I drive my tank with the arrow keys or WASD and fire with Space. Tanks move on a grid-aligned map.
- **As two players**, we see each other's tanks, bullets, and the same enemies in real time, and we share the goal of protecting the base.
- **As a player**, I shoot brick walls to destroy them. Steel walls block bullets. Water blocks tanks but not bullets. Bushes hide tanks visually.
- **As a player**, I clear a level by destroying all enemy tanks in its wave list, then advance to the next level.
- **As a player**, I lose when the base is destroyed or when every player has run out of lives. I then see a Game Over screen with the score and a "Play again" option.
- **As the operator**, I deploy to the Pi with one command, and the server restarts automatically on crash or reboot (systemd).

### v1 scope

| In scope | Out of scope (v1) |
|---|---|
| 1–2 player LAN co-op | PvP mode, >2 players, multiple rooms |
| Server-side enemy AI waves | Power-ups |
| Tiles: brick, steel, water, bush, empty, base | Level editor |
| **3+ original levels** as JSON | Internet play, accounts, auth |
| Lives, score, level progression, game over | Client-side prediction |
| Player joins mid-game | Reconnect into the same slot after a drop |
| Simple original sprites + basic SFX | Mobile/touch controls, gamepad |

## Tech Stack

| Layer | Choice |
|---|---|
| Language | TypeScript (strict mode), ES modules |
| Runtime | Node.js 24 LTS (dev machine + Pi) |
| Monorepo | npm workspaces |
| Client | Phaser 3 (latest 3.x), Vite (latest stable) |
| Server | Node `http` + `ws` (WebSocket), no web framework |
| Shared | Pure TS game simulation + protocol types, zero runtime deps |
| Message validation | Hand-written type guards in `shared/protocol` (no schema lib in v1) |
| Unit/integration tests | Vitest + `@vitest/coverage-v8` |
| E2E tests | Playwright (Chromium) |
| Lint/format | ESLint (typescript-eslint) + Prettier |
| Deploy | `rsync` over SSH + systemd unit on the Pi |

Exact versions are pinned in `package-lock.json` when the project is scaffolded.

## Commands

```bash
# Install (root, all workspaces)
npm install

# Dev: server on :8080 with watch, plus Vite dev server on :5173 proxying /ws to :8080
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
npm start                    # node packages/server/dist/main.js  (serves client + ws on PORT=8080)

# Deploy to the Pi (needs PI_HOST, e.g. PI_HOST=pi@raspberrypi.local)
npm run deploy               # build, rsync, npm ci --omit=dev on Pi, systemctl restart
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
│   │   │   ├── session.ts      → Player slots, join/leave, broadcast
│   │   │   └── http.ts         → Static file serving of client dist
│   │   └── test/               → Integration tests (real ws clients against an in-process server)
│   └── client/                 → Phaser 3 + Vite
│       ├── src/
│       │   ├── scenes/         → Boot, Lobby, Game, GameOver
│       │   ├── net/            → WebSocket client, snapshot buffer, interpolation
│       │   ├── render/         → Sprite/texture generation (original art)
│       │   └── input/          → Keyboard → input messages
│       └── test/               → Vitest unit tests for net/interpolation and input mapping
├── e2e/                        → Playwright specs (two-player join, gameplay smoke)
└── deploy/
    ├── ironclad.service        → systemd unit
    └── deploy.sh               → rsync + remote restart script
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

## Code Style

- TypeScript `strict: true`, `noUncheckedIndexedAccess: true`. No `any`. Use `unknown` plus type guards at trust boundaries (network input).
- **Sim code is functional and pure:** state in, new state or events out. No `Date.now()`, no `Math.random()`: time is passed in and randomness comes from a seeded PRNG in the state.
- Naming: `camelCase` for functions and variables, `PascalCase` for types and classes, `SCREAMING_SNAKE` for constants, `kebab-case` or `camelCase.ts` filenames, consistent per package.
- Discriminated unions for messages and entities. Exhaustive `switch` with a `never` check.
- Prettier defaults with `printWidth: 100` and single quotes.
- No default exports.

```ts
// packages/shared/src/protocol/messages.ts
export type ClientMessage =
  | { type: 'join' }
  | { type: 'input'; seq: number; dir: Direction | null; fire: boolean };

export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'object' || raw === null || !('type' in raw)) return null;
  switch (raw.type) {
    case 'join':
      return { type: 'join' };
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

| Level | Tool | Location | What it covers |
|---|---|---|---|
| Unit | Vitest | `packages/shared/test` | Movement and grid alignment, collisions (tank/tile, bullet/tile, bullet/tank, bullet/bullet), brick destruction, steel/water/bush rules, base destruction → game over, lives and respawn, wave spawning, enemy AI decisions with a seeded PRNG, level loading and validation, protocol guards (malformed input rejected) |
| Unit | Vitest | `packages/client/test` | Snapshot buffer and interpolation math, keyboard → input message mapping |
| Integration | Vitest + real `ws` | `packages/server/test` | Join assigns P1/P2, 3rd join rejected, inputs affect broadcast snapshots, disconnect frees the slot, malformed or oversized messages are dropped without crashing |
| E2E | Playwright | `e2e/` | Built server + 2 browser contexts: both join, both tanks visible in each client, one player shoots a brick and the other client sees it removed |
| Perf (manual) | script | `packages/server/test/perf` | Sim tick of 2 players + max enemies stays well under the 33 ms budget (target <5 ms on the Pi) |

- **TDD for `shared/sim`**: write the failing test first for every rule.
- **Coverage gates:** `shared` ≥ 90% lines/branches, `server` ≥ 80%. `client` has no hard gate, but its `net/` code must be covered.
- Tests are deterministic: no real timers in sim tests (pass `dtMs` explicitly), fixed seeds, and no sleeps in integration tests (await messages).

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
- Anything that runs on the Pi itself (deploy, systemd changes, opening ports).
- Expanding v1 scope (power-ups, editor, PvP, reconnect, internet play).

**Never**
- Use names, sprites, sounds, fonts, or level layouts from existing commercial games.
- Commit secrets, SSH keys, or hostnames/IPs of the user's private network (use the `PI_HOST` env var).
- Delete or skip failing tests to get a green build without approval.
- Put game rules in the client: the server is authoritative.
- Push to a remote or create a GitHub repo without being asked.

## Success Criteria

1. `npm install && npm run build && npm test && npm run test:e2e` all pass on a clean checkout.
2. Coverage: `shared` ≥ 90% lines/branches, `server` ≥ 80% lines.
3. On a Raspberry Pi 4/5, `npm run deploy` gets the game running. `systemctl status` shows it active, and it survives a reboot.
4. Two browsers on different LAN machines can join the same game, and each sees the other's tank move with no visible stutter at 60 FPS rendering.
5. The server sim tick stays under **5 ms average** on the Pi with 2 players and the maximum on-screen enemies (4 at a time, 20 per level).
6. **3 original levels** are playable end-to-end: clearing a wave advances the level, and the base being destroyed or all lives lost shows Game Over with the score.
7. Sending malformed JSON, unknown message types, or messages over 1 KB never crashes the server (covered by integration tests).
8. Pi server RSS memory is under 150 MB after a 30-minute session.

## Open Questions

1. **Game title:** is "Ironclad Grid" OK as the working name, or do you have one?
2. **Pi model:** 4 or 5? This affects the perf target. ARMv6/7 (Pi Zero/3, 32-bit) would need different assumptions.
3. **Mid-game join:** when Player 2 joins while Player 1 is mid-level, should they spawn immediately (assumed) or wait for the next level?
4. **Shared or separate lives:** each player has their own 3 lives (assumed), or one shared pool?
5. **Audio:** include simple synthesized SFX in v1 (assumed yes), or ship silent?
6. **CI:** add a GitHub Actions workflow later, or keep everything local for now?
