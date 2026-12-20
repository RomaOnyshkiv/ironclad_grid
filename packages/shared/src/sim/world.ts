import { CELL, PLAYER_SPAWN_CELLS } from '../constants.ts';
import type { Level } from '../levels/loader.ts';
import { FIRST_SPAWN_INDEX, SPAWN_SHIELD_TICKS } from './rules.ts';
import type { EnemyType, GameSettings, Slot } from '../types.ts';
import type { PlayerState, Tank, WorldState } from './types.ts';

export function createWorld(level: Level, settings: GameSettings, seed: number): WorldState {
  const state: WorldState = {
    tick: 0,
    rng: seed >>> 0,
    nextId: 1,
    levelName: level.name,
    tiles: [...level.tiles],
    players: [],
    enemies: [],
    bullets: [],
    waveQueue: [...level.waves],
    pendingSpawns: [],
    nextSpawnIndex: FIRST_SPAWN_INDEX,
    spawnCooldown: 0,
    baseDestroyed: false,
    status: 'playing',
  };
  const slots: Slot[] = settings.mode === 2 ? ['P1', 'P2'] : ['P1'];
  for (const slot of slots) {
    const player: PlayerState = {
      slot,
      lives: settings.lives === 'unlimited' ? null : settings.lives,
      score: 0,
      tank: null,
      respawnTicks: 0,
      present: true,
      kills: emptyKills(),
    };
    player.tank = spawnPlayerTank(state, slot);
    state.players.push(player);
  }
  return state;
}

export function spawnPlayerTank(state: WorldState, slot: Slot): Tank {
  const cell = PLAYER_SPAWN_CELLS[slot];
  return {
    id: state.nextId++,
    side: 'player',
    slot,
    enemyType: null,
    x: cell.x * CELL,
    y: cell.y * CELL,
    dir: 'up',
    moving: false,
    shieldTicks: SPAWN_SHIELD_TICKS,
    hp: 1,
    aiTurnTicks: 0,
  };
}

/** Deep copy of the world. Explicit (rather than structuredClone) so shared stays runtime-agnostic. */
export function cloneWorld(state: WorldState): WorldState {
  return {
    ...state,
    tiles: [...state.tiles],
    players: state.players.map((p) => ({
      ...p,
      tank: p.tank ? { ...p.tank } : null,
      kills: { ...p.kills },
    })),
    enemies: state.enemies.map((e) => ({ ...e })),
    bullets: state.bullets.map((b) => ({ ...b })),
    waveQueue: [...state.waveQueue],
    pendingSpawns: state.pendingSpawns.map((p) => ({ ...p })),
  };
}

export function emptyKills(): Record<EnemyType, number> {
  return { scout: 0, trooper: 0, gunner: 0, juggernaut: 0 };
}

/**
 * The world for the next stage: new layout and wave; players keep lives, score and
 * presence. Present players with lives start at their spawn with a fresh shield. Pure.
 */
export function nextStage(prev: WorldState, level: Level): WorldState {
  const state = cloneWorld(prev);
  state.levelName = level.name;
  state.tiles = [...level.tiles];
  state.enemies = [];
  state.bullets = [];
  state.waveQueue = [...level.waves];
  state.pendingSpawns = [];
  state.nextSpawnIndex = FIRST_SPAWN_INDEX;
  state.spawnCooldown = 0;
  state.baseDestroyed = false;
  state.status = 'playing';
  for (const player of state.players) {
    player.kills = emptyKills();
    player.respawnTicks = 0;
    const canPlay = player.present && (player.lives === null || player.lives > 0);
    player.tank = canPlay ? spawnPlayerTank(state, player.slot) : null;
  }
  return state;
}
