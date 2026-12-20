import { advanceBullets, tryFire } from './bullets.ts';
import { checkLevelComplete, tickEnemyAi, tickSpawns } from './enemies.ts';
import { checkAllPlayersOut, tickPlayers } from './lives.ts';
import { moveTank } from './movement.ts';
import { PLAYER_BULLET_SPEED, PLAYER_SPEED } from './rules.ts';
import type { PlayerInputs, SimEvent, StepResult, WorldState } from './types.ts';
import { cloneWorld } from './world.ts';

/** Advances the world by one fixed tick. Pure: returns a new state. */
export function step(prev: WorldState, inputs: PlayerInputs): StepResult {
  const state = cloneWorld(prev);
  const events: SimEvent[] = [];
  state.tick++;
  if (state.status !== 'playing') return { state, events };

  tickPlayers(state, events);
  tickSpawns(state, events);

  for (const player of state.players) {
    const tank = player.tank;
    if (!tank) continue;
    const input = inputs[player.slot];
    if (input?.dir) {
      moveTank(state, tank, input.dir, PLAYER_SPEED);
    } else {
      tank.moving = false;
    }
  }

  for (const player of state.players) {
    if (player.tank && inputs[player.slot]?.fire) {
      tryFire(state, player.tank, PLAYER_BULLET_SPEED, events);
    }
  }

  tickEnemyAi(state, events);

  advanceBullets(state, events);
  checkAllPlayersOut(state, events);
  checkLevelComplete(state, events);
  return { state, events };
}
