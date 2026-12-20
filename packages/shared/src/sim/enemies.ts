import { BASE_CELL, CELL, ENEMY_SPAWN_CELLS, TANK_SIZE, type CellPos } from '../constants.ts';
import { DIRECTIONS, type Direction, type EnemyType } from '../types.ts';
import { hasBulletInFlight, tryFire } from './bullets.ts';
import { overlaps, tankRect } from './geometry.ts';
import { allTanks, moveTank } from './movement.ts';
import { pick, random, randomInt } from './rng.ts';
import {
  AI_BASE_BIAS,
  AI_FIRE_CHANCE,
  AI_FIRE_CHANCE_BLOCKED,
  AI_TURN_MAX_TICKS,
  AI_TURN_MIN_TICKS,
  ENEMY_SPAWN_INTERVAL_TICKS,
  ENEMY_STATS,
  MAX_ACTIVE_ENEMIES,
  SPAWN_SPARKLE_TICKS,
} from './rules.ts';
import type { Bullet, SimEvent, Tank, WorldState } from './types.ts';

export function spawnEnemyTank(
  state: WorldState,
  type: EnemyType,
  x: number,
  y: number,
  dir: Direction = 'down',
): Tank {
  return {
    id: state.nextId++,
    side: 'enemy',
    slot: null,
    enemyType: type,
    x,
    y,
    dir,
    moving: false,
    shieldTicks: 0,
    hp: ENEMY_STATS[type].hp,
    aiTurnTicks: 0,
  };
}

function spawnCell(index: number): CellPos {
  const cell = ENEMY_SPAWN_CELLS[index % ENEMY_SPAWN_CELLS.length];
  if (!cell) throw new Error(`no enemy spawn point ${index}`);
  return cell;
}

/** The role of an enemy tank; player tanks have none. */
export function enemyTypeOf(tank: Tank): EnemyType {
  if (tank.enemyType === null) throw new Error(`tank ${tank.id} is not an enemy`);
  return tank.enemyType;
}

/** Enemies still to defeat this stage: queued, materialising and on the field. */
export function enemiesRemaining(state: WorldState): number {
  return state.waveQueue.length + state.pendingSpawns.length + state.enemies.length;
}

/** Queues new spawn sparkles and materialises finished ones. */
export function tickSpawns(state: WorldState, events: SimEvent[]): void {
  for (const pending of [...state.pendingSpawns]) {
    const cell = spawnCell(pending.spawnIndex);
    const pos = { x: cell.x * CELL, y: cell.y * CELL };
    if (pending.ticksLeft > 1) {
      pending.ticksLeft--;
      continue;
    }
    // Wait at the last sparkle frame while something stands on the spawn point.
    if (allTanks(state).some((t) => overlaps(tankRect(t), tankRect(pos)))) continue;
    state.pendingSpawns = state.pendingSpawns.filter((p) => p !== pending);
    state.enemies.push(spawnEnemyTank(state, pending.type, pos.x, pos.y));
    events.push({ type: 'enemySpawned', enemyType: pending.type });
  }

  if (state.spawnCooldown > 0) {
    state.spawnCooldown--;
    return;
  }
  const active = state.enemies.length + state.pendingSpawns.length;
  const next = state.waveQueue[0];
  if (next === undefined || active >= MAX_ACTIVE_ENEMIES) return;

  state.waveQueue.shift();
  const spawnIndex = state.nextSpawnIndex;
  const cell = spawnCell(spawnIndex);
  state.pendingSpawns.push({ type: next, spawnIndex, ticksLeft: SPAWN_SPARKLE_TICKS });
  state.nextSpawnIndex = (spawnIndex + 1) % ENEMY_SPAWN_CELLS.length;
  state.spawnCooldown = ENEMY_SPAWN_INTERVAL_TICKS;
  events.push({ type: 'enemySpawning', x: cell.x * CELL, y: cell.y * CELL });
}

/** Moves and fires every enemy according to its simple AI. */
export function tickEnemyAi(state: WorldState, events: SimEvent[]): void {
  for (const enemy of state.enemies) {
    const stats = ENEMY_STATS[enemyTypeOf(enemy)];
    enemy.aiTurnTicks--;
    if (enemy.aiTurnTicks <= 0) {
      enemy.dir = chooseHeading(state, enemy);
      enemy.aiTurnTicks = randomInt(state, AI_TURN_MIN_TICKS, AI_TURN_MAX_TICKS);
    }
    const moved = moveTank(state, enemy, enemy.dir, stats.speed);
    const blocked = moved < stats.speed;
    if (blocked) enemy.aiTurnTicks = 0; // pick a new heading next tick

    if (!hasBulletInFlight(state, enemy)) {
      const chance = blocked ? AI_FIRE_CHANCE_BLOCKED : AI_FIRE_CHANCE;
      if (random(state) < chance) tryFire(state, enemy, stats.bulletSpeed, events);
    }
  }
}

/** Mostly random wandering, with a bias toward the base. */
function chooseHeading(state: WorldState, enemy: Tank): Direction {
  if (random(state) >= AI_BASE_BIAS) return pick(state, DIRECTIONS);
  const dx = BASE_CELL.x * CELL + CELL - (enemy.x + TANK_SIZE / 2);
  const dy = BASE_CELL.y * CELL + CELL - (enemy.y + TANK_SIZE / 2);
  const options: Direction[] = [];
  if (Math.abs(dx) >= CELL) options.push(dx > 0 ? 'right' : 'left');
  if (Math.abs(dy) >= CELL) options.push(dy > 0 ? 'down' : 'up');
  return options.length > 0 ? pick(state, options) : 'down';
}

/** A player bullet reached an enemy tank: chip armor or destroy it and score. */
export function hitEnemyTank(
  state: WorldState,
  enemy: Tank,
  bullet: Bullet,
  events: SimEvent[],
): void {
  enemy.hp--;
  if (enemy.hp > 0) {
    events.push({ type: 'armorHit', x: enemy.x, y: enemy.y });
    return;
  }
  state.enemies = state.enemies.filter((e) => e.id !== enemy.id);
  const type = enemyTypeOf(enemy);
  const shooter = state.players.find((p) => p.slot === bullet.slot);
  if (shooter) {
    shooter.score += ENEMY_STATS[type].score;
    shooter.kills[type]++;
  }
  events.push({
    type: 'enemyDestroyed',
    enemyType: type,
    slot: bullet.slot,
    x: enemy.x,
    y: enemy.y,
  });
}

/** The stage is won once every queued enemy has spawned and been destroyed. */
export function checkLevelComplete(state: WorldState, events: SimEvent[]): void {
  if (state.status === 'playing' && enemiesRemaining(state) === 0) {
    state.status = 'levelComplete';
    events.push({ type: 'levelComplete' });
  }
}
