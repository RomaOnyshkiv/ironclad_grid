# Implementation Plan: Ironclad Grid

> Source of truth: [`SPEC.md`](../SPEC.md) (approved v4, 2026-12-19). This plan implements it; if they ever disagree, update the spec first.

## Overview

We build a TypeScript monorepo (`shared` / `server` / `client`) for a LAN co-op tank game:

- `shared`: an authoritative, deterministic simulation used by both sides.
- `server`: a Node + `ws` server on a Raspberry Pi 5, with a lobby, a rejoin flow, and the game loop.
- `client`: a Phaser 3 browser client that renders, reads input, and plays synthesized sound effects.
- Ops: a systemd deploy, a release-branch helper, and a release-only Jenkins pipeline.

The work starts with a **walking skeleton** (browser ↔ server ↔ Playwright) to retire the integration risk early. Next comes the pure simulation, test-first. Then the networked vertical slices (lobby → gameplay → rejoin). Content, sound, performance, and ops come last.

## Architecture Decisions

| Decision                                                                                                                                                                                                                                                                                                                                                                     | Rationale                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Coordinate system:** 26×26 grid of 8-unit cells (208×208 world units), i.e. a 13×13 **block** arena (SPEC "Gameplay & playfield"). Positions are **integers** in world units. A tank occupies 2×2 cells (16×16). Bricks are destroyed **per cell**. Steel is indestructible in v1.                                                                                         | Integer math keeps the sim deterministic across the Pi (ARM64) and the dev machine (x64). Per-cell bricks allow partial wall damage.           |
| **Speeds are expressed per tick** (fixed 30 Hz, `TICK_MS = 1000/30`). `step()` takes a tick count, not wall-clock time.                                                                                                                                                                                                                                                      | Removes float drift and makes tests exact: "after 3 ticks the tank is at x+6".                                                                 |
| **Movement snaps** to an 8-unit grid lane when the tank turns 90°.                                                                                                                                                                                                                                                                                                           | Classic grid-tank feel, and it prevents tanks getting stuck on wall corners.                                                                   |
| **Seeded PRNG** (mulberry32) lives in `WorldState` and is advanced only by the sim.                                                                                                                                                                                                                                                                                          | Enemy AI and spawns are reproducible in tests and replays.                                                                                     |
| **Sim API:** `createWorld(level, settings, seed)` → `WorldState`, and `step(state, inputs) → { state, events }`. Events (`fired`, `brickHit`, `tankDestroyed`, `baseDestroyed`, `levelComplete`, `gameOver`, …) drive the sounds and the session.                                                                                                                            | A pure function with an event stream is easy to unit-test. The server forwards events in snapshots, and the client maps events to sounds.      |
| **Session is a pure class** with injected `Clock` and `Transport` interfaces. The `ws` adapter is a thin layer around it.                                                                                                                                                                                                                                                    | The lobby, rejoin, and timeout logic is unit-testable with fake timers, without sockets. Integration tests then cover only the wiring.         |
| **Snapshot = full state** (tanks, bullets, a run-length-encoded tile array, HUD, and events since the last snapshot) as JSON.                                                                                                                                                                                                                                                | It's simple, a 26×26 map is small, and the LAN has plenty of bandwidth. We'd move to binary or delta encoding only if performance requires it. |
| **Photo skin is resolved server-side.** The client sends a `skin` preference, and the server checks `user_photo/` and broadcasts the resolved skin. Photos are looked up by **listing the directory**, never by building a path from the name, and served from `/user-photo/:name`. `skin` is part of the protocol from T3, so adding photos later needs no protocol change. | Authoritative and traversal-safe. Both clients render the same skin.                                                                           |
| **Release name** comes from the `RELEASE_NAME` env var at build time (default `dev`). Vite injects it into the client; the server reads it into `/health`.                                                                                                                                                                                                                   | One value from Jenkins appears in both the footer and `/health`.                                                                               |
| **Original art** is drawn at boot into Phaser textures with `Graphics.generateTexture`. **Sound effects** are synthesized into `AudioBuffer`s with Web Audio at boot.                                                                                                                                                                                                        | No asset files from elsewhere, and nothing that could copy another game's look.                                                                |

## Dependency Graph

```
T1 tooling ─► T2 walking skeleton (server http+ws, client boot, Playwright)
                   │
T3 protocol ◄──────┤
T4 levels/grid ──► T5 movement ──► T6 bullets ──► T7 lives/score ──► T8 enemies/waves
                                                                          │
T3 + T7 ──► T9 session: lobby ──► T10 session: disconnect/rejoin/pause     │
                                        │                                 │
                    T11 server wiring (ws + loop + snapshots) ◄────────────┘
                                        │
                    T12 client lobby UI ──► T13 client game render+input ──► T14 HUD, game over, rejoin UI
                                                                                  │
                    T14a photo skin: server ──► T14b photo skin: client
                    T15 levels 2–3 + progression   T16 SFX   T17 perf              │
                                                                                  ▼
                    T18 deploy/systemd ──► T19 release-branch script ──► T20 Jenkinsfile
```

## Phases & Checkpoints

### Phase 1: Foundation (T1–T2)

Repo, tooling, and a walking skeleton that proves Vite + Phaser + `ws` + Playwright work together, both locally and in the production build.
**Checkpoint A:** `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e` are green, and the browser shows "Connected · dev". → _Human review._

### Phase 2: Simulation core (T3–T8, all TDD in `shared`)

Protocol guards, levels, movement, bullets, lives and score, enemies and waves.
**Checkpoint B:** `shared` coverage ≥ 90% lines and branches, and a scripted "headless game" test plays level 1 to completion with fixed inputs. → _Human review._

### Phase 3: Networked play (T9–T14b)

Session state machine → server wiring → client lobby → game rendering → HUD, game over, and rejoin → photo skin.
**Checkpoint C:** all four E2E scenarios from the spec (1P start, 2P lobby + shared brick, rejoin, photo skin) pass, `server` coverage is ≥ 80%, and there's a manual 2-browser playthrough on the dev machine. → _Human review (play it)._

### Phase 4: Content & polish (T15–T17)

Three original levels with progression, synthesized sound effects, and the performance and memory scripts.
**Checkpoint D:** all three levels are playable end-to-end, sounds fire on every listed event, and the perf script reports a tick under 5 ms on the dev machine.

### Phase 5: Ops (T18–T20)

systemd + deploy script, the release-branch helper, and the Jenkinsfile.
**Checkpoint E (final):** every success criterion in SPEC.md is checked off. Items that need the Pi or Jenkins (criteria 3, 5, 6, 9, 12) are verified **by you** or **with your explicit go-ahead**, per the "Ask first" boundary.

## Risks and Mitigations

| Risk                                                                             | Impact                       | Mitigation                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Playwright Chromium on Raspberry Pi OS arm64 isn't an officially supported setup | High (the Jenkins E2E stage) | Keep the Playwright config able to use a system Chromium via `CHROMIUM_PATH`, and document `apt install chromium` as the fallback in the Jenkinsfile prerequisites. Don't depend on Playwright's bundled browser on the Pi.                           |
| Phaser 3 bundle size and boot time on a low-end client                           | Low                          | Leave optimization out of scope; a LAN load is fast. Check the size once in T13.                                                                                                                                                                      |
| Sim nondeterminism (floats, `Math.random`, iteration order)                      | Med                          | Integer units only, the seeded PRNG, arrays (not object key order) for entities, and an ESLint `no-restricted-globals`/`no-restricted-properties` rule banning `Math.random` and `Date.now` in `shared`.                                              |
| Timing-dependent flakiness in integration and E2E tests                          | Med                          | Session tests use fake timers. Integration tests await specific messages. E2E asserts on DOM and a read-only `window.__ironclad` debug state (present in all builds, since E2E tests the production build; it never contains secrets), not on pixels. |
| Drifting from "classic style" into copying a specific game's look or levels      | High (originality boundary)  | Use an original palette, base emblem, and tank silhouettes. Level layouts are designed from scratch around the layout conventions only. Review the art and levels at Checkpoints C and D.                                                             |
| User photos leaking into git, or path traversal via player names                 | High (privacy/security)      | `.gitignore` with only `.gitkeep`/`README.md` allowed; directory-listing lookup instead of path joins; PNG signature + 2 MB cap; traversal integration tests; deploy excludes `user_photo/`.                                                          |
| Photos are tiny at tank size (16 world units)                                    | Low                          | Render at the canvas scale (around 3×, so ≈48 px) with a circle crop. Check legibility at Checkpoint C, and if needed show a larger photo in the side panel next to the player's lives.                                                               |
| Pi performance under 2 players + 4 enemies                                       | Low (Pi 5 is fast)           | Perf script in T17. Budget: average under 5 ms against a 33 ms tick.                                                                                                                                                                                  |
| Jenkins Git Parameter dropdown appears only after the first run                  | Low                          | Documented in the Jenkinsfile header. The Validate stage stops cleanly when `RELEASE_BRANCH` is empty.                                                                                                                                                |
| Port clash between E2E (8099) and the live game (8080) on the Pi                 | Low                          | `PORT` is env-driven everywhere, and E2E always passes its own port.                                                                                                                                                                                  |

## Parallelization

Work is sequential in a single session by default. If you want parallel agents later, these are safe to split once their prerequisites land:

- T4 (levels) is independent of T3 (protocol).
- T16 (SFX) and T17 (perf) are independent of each other once T13 is done.
- T19 (release script) is independent of everything and can run at any time.
- T9/T10 (session) and T5–T8 (sim) touch different packages. They meet only at T11.

## Open Questions

None. Victory screen, the classic-style roster and playfield, and the extended SFX list are settled (SPEC Decisions 12–14).
