import type { Slot } from '../types.ts';
import { RESPAWN_DELAY_TICKS } from './rules.ts';
import type { PlayerState, SimEvent, Tank, WorldState } from './types.ts';
import { cloneWorld, spawnPlayerTank } from './world.ts';

export function hasLivesLeft(player: PlayerState): boolean {
  return player.lives === null || player.lives > 0;
}

/** Start-of-tick bookkeeping: shields wear off, waiting players respawn. */
export function tickPlayers(state: WorldState, events: SimEvent[]): void {
  for (const player of state.players) {
    if (player.tank) {
      player.tank.shieldTicks = Math.max(0, player.tank.shieldTicks - 1);
      continue;
    }
    if (!player.present || player.respawnTicks <= 0) continue;
    player.respawnTicks--;
    if (player.respawnTicks === 0) {
      player.tank = spawnPlayerTank(state, player.slot);
      events.push({ type: 'playerSpawned', slot: player.slot });
    }
  }
}

/** An enemy bullet reached a player tank: destroy it unless shielded. */
export function hitPlayerTank(state: WorldState, tank: Tank, events: SimEvent[]): void {
  const player = state.players.find((p) => p.tank?.id === tank.id);
  if (!player || tank.shieldTicks > 0) return;
  player.tank = null;
  if (player.lives !== null) player.lives--;
  player.respawnTicks = hasLivesLeft(player) ? RESPAWN_DELAY_TICKS : 0;
  events.push({ type: 'playerDestroyed', slot: player.slot, x: tank.x, y: tank.y });
}

/** The game is lost once every player (present or not) has used up their lives. */
export function checkAllPlayersOut(state: WorldState, events: SimEvent[]): void {
  if (state.status !== 'playing') return;
  if (state.players.every((p) => !hasLivesLeft(p) && !p.tank)) {
    state.status = 'gameOver';
    events.push({ type: 'gameOver' });
  }
}

/**
 * Marks a player as connected or disconnected. Leaving removes the tank without costing
 * a life; returning brings a shielded tank back at once if lives remain. Pure.
 */
export function setPlayerPresent(prev: WorldState, slot: Slot, present: boolean): WorldState {
  const state = cloneWorld(prev);
  const player = state.players.find((p) => p.slot === slot);
  if (!player) return state;
  player.present = present;
  player.respawnTicks = 0;
  if (!present) {
    player.tank = null;
  } else if (!player.tank && hasLivesLeft(player)) {
    player.tank = spawnPlayerTank(state, slot);
  }
  return state;
}
