/**
 * Tick benchmark: 2 bot players on the real stages (unlimited lives), measuring one
 * simulation step plus building and encoding the snapshot (the server's per-tick work).
 *
 *   npm run perf            # default 10 000 ticks
 *   PERF_TICKS=50000 npm run perf
 *
 * Exits non-zero if the average exceeds the budget (SPEC success criterion: < 5 ms on the Pi).
 */
import {
  createWorld,
  DIRECTIONS,
  LEVELS,
  step,
  type PlayerInputs,
  type WorldState,
} from '@ironclad/shared';
import { buildSnapshot } from '../../src/snapshot.ts';

const TICKS = Number(process.env.PERF_TICKS ?? 10_000);
const BUDGET_MS = 5;

let seed = 1;
let level = 0;
const newGame = (): WorldState =>
  createWorld(LEVELS[level++ % LEVELS.length]!, { mode: 2, lives: 'unlimited' }, seed++);

let world = newGame();
let inputs: PlayerInputs = {};
const samples: number[] = [];
let maxActive = 0;

for (let t = 0; t < TICKS; t++) {
  if (t % 30 === 0) {
    const pick = () => DIRECTIONS[(t * 7 + seed) % DIRECTIONS.length]!;
    inputs = { P1: { dir: pick(), fire: true }, P2: { dir: pick(), fire: t % 60 === 0 } };
  }
  const start = performance.now();
  world = step(world, inputs).state;
  JSON.stringify(buildSnapshot(world, { stage: 1, paused: false, events: [] }));
  samples.push(performance.now() - start);
  maxActive = Math.max(maxActive, world.enemies.length + world.pendingSpawns.length);
  if (world.status !== 'playing') world = newGame();
}

samples.sort((a, b) => a - b);
const avg = samples.reduce((s, v) => s + v, 0) / samples.length;
const pct = (p: number) => samples[Math.min(samples.length - 1, Math.floor(samples.length * p))]!;
const report = {
  ticks: TICKS,
  avgMs: +avg.toFixed(4),
  p50Ms: +pct(0.5).toFixed(4),
  p99Ms: +pct(0.99).toFixed(4),
  maxMs: +samples.at(-1)!.toFixed(4),
  maxActiveEnemies: maxActive,
  budgetMs: BUDGET_MS,
  node: process.version,
  arch: process.arch,
};
console.log(JSON.stringify(report, null, 2));
if (avg > BUDGET_MS) {
  console.error(`FAIL: average tick ${avg.toFixed(3)} ms exceeds ${BUDGET_MS} ms`);
  process.exit(1);
}
