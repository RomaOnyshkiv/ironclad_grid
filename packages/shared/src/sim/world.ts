import { CELL, PLAYER_SPAWN_CELLS } from '../constants.ts';
import type { Level } from '../levels/loader.ts';
import { SPAWN_SHIELD_TICKS } from './rules.ts';
import type { GameSettings, Slot } from '../types.ts';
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
  };
}

/** Deep copy of the world. Explicit (rather than structuredClone) so shared stays runtime-agnostic. */
export function cloneWorld(state: WorldState): WorldState {
  return {
    ...state,
    tiles: [...state.tiles],
    players: state.players.map((p) => ({ ...p, tank: p.tank ? { ...p.tank } : null })),
    enemies: state.enemies.map((e) => ({ ...e })),
    bullets: state.bullets.map((b) => ({ ...b })),
  };
}
