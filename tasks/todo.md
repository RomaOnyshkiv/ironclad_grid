# Task List: Ironclad Grid

> Implements [`SPEC.md`](../SPEC.md) per [`plan.md`](plan.md). One commit per task (Conventional Commits) after `npm run typecheck && npm run lint && npm test` pass.
> Sizes: XS = 1 file · S = 1–2 · M = 3–5 · L = 5–8 (config-only tasks may exceed this).

## Phase 1: Foundation

- [x] **T1: Repo + tooling + `shared` package skeleton** (M; mostly config files)
  - Acceptance: `git init` on `main`; npm workspaces root; `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`); ESLint flat config + Prettier; Vitest workspace config; `.gitignore`/`.editorconfig`/`.nvmrc` (Node 24); `packages/shared` with one passing test; ESLint bans `Math.random`/`Date.now` in `shared`.
  - Verify: `npm install && npm run typecheck && npm run lint && npm test`
  - Files: `package.json`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc`, `vitest.workspace.ts`, `packages/shared/{package.json,tsconfig.json,src/index.ts,test/smoke.test.ts}`

- [x] **T2: Walking skeleton (server serves client, ws hello, `/health`, Playwright smoke)** (L)
  - Acceptance: the server serves `client/dist` + `GET /health` → `{status:'ok', release}` + a `ws` endpoint at `/ws` that replies `hello`; the Phaser Boot scene connects and shows "Connected · {release}"; Vite dev proxies `/ws`; `npm run dev`, `build`, `start` work; Playwright config honours `PORT` and `CHROMIUM_PATH`.
  - Verify: `npm run build && npm run test:e2e` (smoke spec), plus open `http://localhost:8080` manually
  - Files: `packages/server/src/{main.ts,http.ts}`, `packages/client/{index.html,vite.config.ts,src/main.ts,src/scenes/Boot.ts}`, `playwright.config.ts`, `e2e/smoke.spec.ts`

### ✅ Checkpoint A: full pipeline green locally, and the human reviews the skeleton

## Phase 2: Simulation core (TDD, `packages/shared`)

- [x] **T3: Protocol messages + guards** (S)
  - Acceptance: `ClientMessage`/`ServerMessage` unions as in the spec (including `join.skin` and `players[].skin`); `parseClientMessage` validates name (1–16, `[A-Za-z0-9 _-]`), secret (4–32), skin, mode, lives, and input fields; returns `null` for malformed or unknown input, including payloads over 1 KB.
  - Verify: `npx vitest run packages/shared/test/protocol`
  - Files: `shared/src/protocol/{messages.ts,guards.ts}`, `shared/test/protocol.test.ts`

- [x] **T4: Level format, loader/validator, level 1** (M)
  - Acceptance: JSON schema (26×26 cell rows using a char legend, 2 player spawns, 3 top enemy spawns, base at bottom-center with a brick ring, a wave list of 20 enemy types); the validator rejects a bad size, unknown chars, missing base/spawns, or a wave length ≠ 20; one **original** stage 1 layout.
  - Verify: `npx vitest run packages/shared/test/levels`
  - Files: `shared/src/levels/{types.ts,loader.ts,level1.json}`, `shared/test/levels.test.ts`

- [ ] **T5: World state + player movement + tile collision** (M)
  - Acceptance: `createWorld(level, settings, seed)`; `step()` moves tanks by integer speed per tick, snaps to the lane when turning, and is blocked by brick/steel/water/base/map edge/other tanks; bushes don't block.
  - Verify: `npx vitest run packages/shared/test/sim/movement`
  - Files: `shared/src/sim/{world.ts,step.ts,movement.ts,constants.ts}`, `shared/test/sim/movement.test.ts`

- [ ] **T6: Bullets: fire, cooldown, tile hits, bullet vs bullet, base** (M)
  - Acceptance: one bullet in flight per tank; brick cells destroyed on hit (`brickHit` event); steel stops bullets; water and bush let bullets through; bullets cancel each other; a base hit emits `baseDestroyed` and `gameOver`.
  - Verify: `npx vitest run packages/shared/test/sim/bullets`
  - Files: `shared/src/sim/{bullets.ts,step.ts,events.ts}`, `shared/test/sim/bullets.test.ts`

- [ ] **T7: Lives, respawn, score, game-over rules** (S)
  - Acceptance: per-player lives of 3/5/unlimited; a destroyed player respawns at its spawn after a delay while lives remain; unlimited never ends the game through lives; game over when all players are out of lives or the base is destroyed; score per enemy type.
  - Verify: `npx vitest run packages/shared/test/sim/lives`
  - Files: `shared/src/sim/{lives.ts,step.ts}`, `shared/test/sim/lives.test.ts`

- [ ] **T8: Enemies: seeded PRNG, waves, AI, tank hits, level complete** (M)
  - Acceptance: mulberry32 PRNG in state; at most 4 enemies alive, 20 per stage from the wave list, rotating across the 3 top spawns with a spawn-sparkle delay; 4 enemy roles (Scout/Trooper/Gunner/Juggernaut with the speed/bullet/hits/score from the spec; Juggernaut armor emits `armorHit`); players get a spawn shield; AI wanders, fires at random intervals, and biases toward the base; bullet↔tank hits (enemy bullets hurt players, player bullets hurt enemies, no friendly fire); `levelComplete` when the wave is cleared; same seed + inputs → identical state.
  - Verify: `npx vitest run packages/shared` + `npm run test:coverage` (shared ≥ 90%) + headless-game test
  - Files: `shared/src/sim/{rng.ts,enemies.ts,ai.ts,step.ts}`, `shared/test/sim/{enemies.test.ts,headless-game.test.ts}`

### ✅ Checkpoint B: `shared` coverage ≥ 90%, headless level-1 game test green, and the human reviews

## Phase 3: Networked play

- [ ] **T9: Session state machine: lobby flow** (M)
  - Acceptance: a pure `Session` class with injected `Clock`/`Transport`; EMPTY→LOBBY→(PLAYING | WAITING_FOR_P2→PLAYING)→GAME_OVER→LOBBY; host-only `configure`; `name_taken`/`full`/`in_progress`/`invalid` rejections; host leaving the lobby resets the session and notifies P2; either player can trigger play-again and the host keeps its role.
  - Verify: `npx vitest run packages/server/test/session-lobby`
  - Files: `server/src/session.ts`, `server/src/ports.ts`, `server/test/session-lobby.test.ts`

- [ ] **T10: Session: disconnect, rejoin, pause, timeout** (S)
  - Acceptance: a disconnect in PLAYING reserves the slot (score/lives kept, tank removed); rejoin with a matching name + secret (constant-time compare) respawns the tank without losing a life; wrong secret → `bad_credentials`; all disconnected (including 1P) → sim paused, reset after `REJOIN_TIMEOUT` (default 3 min, env); secrets never appear in any outgoing message.
  - Verify: `npx vitest run packages/server/test/session-rejoin` (fake timers)
  - Files: `server/src/session.ts`, `server/test/session-rejoin.test.ts`

- [ ] **T11: Server wiring: ws adapter, 30 Hz loop, 20 Hz snapshots** (M)
  - Acceptance: `ws` messages pass through `parseClientMessage` (a 1 KB `maxPayload`; malformed messages dropped and logged without content); game loop drives `step()`; snapshots carry tiles (RLE), tanks, bullets, HUD, and events; integration tests with real `ws` clients cover lobby → play → input moves the tank → disconnect/rejoin; `server` coverage ≥ 80%.
  - Verify: `npx vitest run packages/server` + `npm run test:coverage`
  - Files: `server/src/{wsAdapter.ts,gameLoop.ts,snapshot.ts,main.ts}`, `server/test/integration.test.ts`

- [ ] **T12: Client: Join, Lobby (mode/lives), WaitingForP2 scenes** (M)
  - Acceptance: a net client with reconnect-free ws handling; the Join form (name, secret); the host sees mode/lives controls; P2 sees read-only settings; the waiting screen; rejection reasons shown; lobby view state derived from `lobbyState` is unit-tested; E2E (a) 1P start.
  - Verify: `npx vitest run packages/client` + `npm run test:e2e -- e2e/lobby.spec.ts`
  - Files: `client/src/net/client.ts`, `client/src/scenes/{Join.ts,Lobby.ts,WaitingForP2.ts}`, `client/test/lobbyView.test.ts`, `e2e/lobby.spec.ts`

- [ ] **T13: Client: Game scene, textures, interpolation, input** (M)
  - Acceptance: an original pixel-style palette and silhouettes; textures generated at boot (2 player tanks, 4 enemy types + Juggernaut armor tints, brick/steel/water/bush, an original base emblem, spawn sparkle, explosion frames); black arena plus a right-side panel layout; a snapshot buffer rendering 100 ms behind with lerp; bushes drawn above tanks; keyboard (arrows/WASD + Space) → `input` sent only on change; interpolation and input mapping are unit-tested; E2E (b) 2P shared brick destruction.
  - Verify: `npx vitest run packages/client` + `npm run test:e2e -- e2e/coop.spec.ts`
  - Files: `client/src/render/textures.ts`, `client/src/net/snapshotBuffer.ts`, `client/src/input/keyboard.ts`, `client/src/scenes/Game.ts`, `e2e/coop.spec.ts`

- [ ] **T14: Client: HUD, Game Over, rejoin flow** (S/M)
  - Acceptance: the side-panel HUD shows the enemy reserve icons, each player's lives (∞ for unlimited), and the stage number; score is shown on the stage-clear and Game Over screens; the "STAGE N" intro card; plus a "P2 disconnected, waiting to rejoin…" indicator; the GameOver scene shows the score and a "Play again" button; reopening the page with the same name + secret rejoins; E2E (c) rejoin.
  - Verify: `npm run test:e2e` (all three specs)
  - Files: `client/src/scenes/{Hud.ts,GameOver.ts}`, `e2e/rejoin.spec.ts`

- [ ] **T14a: Photo skin, server side** (M)
  - Acceptance: `userPhotos.ts` finds `<name>.png` by directory listing (exact match first, then case-insensitive), checks the PNG signature and the 2 MB cap; `GET`/`HEAD /user-photo/:name` → 200/404 with `no-cache`; the session resolves the requested skin (photo without a file → classic + a notice) and broadcasts the resolved `skin`; `USER_PHOTO_DIR` env; `user_photo/.gitkeep` + `README.md`, and `.gitignore` excludes everything else; traversal tests (`..%2F`, encoded slashes, absolute paths).
  - Verify: `npx vitest run packages/server/test/{userPhotos,integration}` + `git check-ignore user_photo/test.png`
  - Files: `server/src/{userPhotos.ts,http.ts,session.ts}`, `server/test/userPhotos.test.ts`, `user_photo/{.gitkeep,README.md}`, `.gitignore`

- [ ] **T14b: Photo skin, client side** (M)
  - Acceptance: the Join screen has a Classic/Photo toggle, with Photo enabled after a debounced `HEAD /user-photo/:name` returns 200; the photo is loaded as a texture, center-cropped, circle-masked, kept upright, with a barrel on the facing side and a P1/P2 ring; enemies are unaffected; the fallback notice is shown; skin view logic is unit-tested; E2E (d) uses a generated fixture image at `e2e/fixtures/user_photo/`.
  - Verify: `npx vitest run packages/client` + `npm run test:e2e -- e2e/photo-skin.spec.ts`
  - Files: `client/src/scenes/Join.ts`, `client/src/render/photoSkin.ts`, `client/test/photoSkin.test.ts`, `e2e/photo-skin.spec.ts`, `e2e/fixtures/user_photo/`

### ✅ Checkpoint C: all E2E green, `server` ≥ 80%, and the human plays a 2-browser game locally

## Phase 4: Content & polish

- [ ] **T15: Levels 2–3 + progression + victory** (S)
  - Acceptance: two more **original** stage layouts with harder wave mixes; `levelComplete` → stage-clear tally → next stage (keeping lives and score); after stage 3, a Victory screen → play again; a test confirms all level files validate.
  - Verify: `npx vitest run packages/shared/test/levels` + a manual playthrough
  - Files: `shared/src/levels/{level2.json,level3.json,index.ts}`, `server/src/session.ts`, `client/src/scenes/GameOver.ts`

- [ ] **T16a: SFX engine + one-shot effects** (M)
  - Acceptance: a small Web Audio synth (oscillators + noise + envelopes) renders buffers at boot; one-shots for fire, steel clank, brick hit, enemy destroyed, armor hit, player destroyed, base destroyed, enemy spawn, player spawn, rejoin chime, partner-disconnected alert, menu move/confirm; triggered from snapshot events and UI; mute toggle (M key); the event→sound mapping is unit-tested.
  - Verify: `npx vitest run packages/client/test/sfx` + a manual listen
  - Files: `client/src/audio/{synth.ts,sfx.ts,events.ts}`, `client/test/sfx.test.ts`

- [ ] **T16b: Engine loops + jingles** (S)
  - Acceptance: player engine hum loops while moving (the enemy hum is quieter), with no clicks on start/stop; **original** short jingles for stage start, stage clear, game over, and victory; loop start/stop logic is unit-tested.
  - Verify: `npx vitest run packages/client/test/sfx` + a manual listen
  - Files: `client/src/audio/{loops.ts,jingles.ts}`, `client/test/sfx-loops.test.ts`

- [ ] **T17: Perf + memory scripts** (S)
  - Acceptance: `npm run perf` runs 2 bots + max enemies for 10k ticks and reports avg/p99 tick time; `npm run soak` runs a server with 2 bot clients for N minutes and reports RSS.
  - Verify: `npm run perf` (avg under 5 ms locally)
  - Files: `server/test/perf/{tick.bench.ts,soak.ts}`, `package.json`

### ✅ Checkpoint D: 3 stages playable, every SFX plays on its event, perf within budget, and the human reviews the art and levels for originality

## Phase 5: Ops

- [ ] **T18: systemd unit + deploy script** (S)
  - Acceptance: `deploy/ironclad.service` (Restart=always, `PORT`/`REJOIN_TIMEOUT`/`RELEASE_NAME`/`USER_PHOTO_DIR` env, non-root user); deploy creates `${DEPLOY_DIR}/user_photo` if missing and **never** overwrites or deletes it (rsync `--exclude user_photo/`, and the local copy skips it); `deploy/deploy.sh` does a local install into `DEPLOY_DIR` when `PI_HOST` is unset and an rsync+ssh install otherwise, ending with `sudo systemctl restart ironclad`; `shellcheck` is clean; `--dry-run` flag.
  - Verify: `shellcheck deploy/deploy.sh` + `DEPLOY_DIR=$(mktemp -d) deploy/deploy.sh --dry-run`
  - Files: `deploy/{ironclad.service,deploy.sh}`, `package.json`

- [ ] **T19: Release-branch helper** (S)
  - Acceptance: `npm run release:branch` creates `release/R-{mm}-{dd}-{n}` from `origin/main` (or local `main`), with a per-day `n` starting at 0, ignoring other days, and checking local and remote branches; pushes only with `--push`; a test runs against a temp git repo.
  - Verify: `npm run test:scripts` (runs `scripts/test/create-release-branch.test.sh`) + `shellcheck`
  - Files: `scripts/create-release-branch.sh`, `scripts/test/create-release-branch.test.sh`, `package.json`

- [ ] **T20: Jenkinsfile** (S)
  - Acceptance: declarative pipeline matching the spec's 9 stages; a `gitParameter` `RELEASE_BRANCH` filtered to `origin/(release/R-.*)`; Validate stage enforces the regex and stops cleanly when empty; build display name = release; publishes JUnit and coverage; archives the Playwright report; E2E on `PORT=8099`; prerequisites documented in a header comment.
  - Verify: if `JENKINS_URL` is available, use the declarative linter endpoint (`/pipeline-model-converter/validate`); otherwise **the human** runs it on the Pi Jenkins
  - Files: `Jenkinsfile`

### ✅ Checkpoint E (final): SPEC.md success criteria 1–13. Pi- and Jenkins-dependent checks (3, 5, 6, 9, 12) are run by the human, or with explicit approval
