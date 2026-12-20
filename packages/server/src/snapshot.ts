import {
  CELL,
  ENEMY_SPAWN_CELLS,
  encodeTiles,
  enemiesRemaining,
  type SimEvent,
  type SnapshotMessage,
  type WorldState,
} from '@ironclad/shared';

export interface SnapshotExtras {
  stage: number;
  paused: boolean;
  events: SimEvent[];
}

/** Converts the authoritative world into the wire snapshot. Contains no player identity data. */
export function buildSnapshot(world: WorldState, extras: SnapshotExtras): SnapshotMessage {
  const tanks = [...world.players.flatMap((p) => (p.tank ? [p.tank] : [])), ...world.enemies];
  return {
    type: 'snapshot',
    tick: world.tick,
    tiles: encodeTiles(world.tiles),
    tanks: tanks.map((t) => ({
      id: t.id,
      side: t.side,
      slot: t.slot,
      enemyType: t.enemyType,
      x: t.x,
      y: t.y,
      dir: t.dir,
      moving: t.moving,
      shielded: t.shieldTicks > 0,
      hp: t.hp,
    })),
    bullets: world.bullets.map((b) => ({ id: b.id, side: b.side, x: b.x, y: b.y, dir: b.dir })),
    sparkles: world.pendingSpawns.map((p) => {
      const cell = ENEMY_SPAWN_CELLS[p.spawnIndex] ?? { x: 0, y: 0 };
      return { x: cell.x * CELL, y: cell.y * CELL };
    }),
    hud: {
      stage: extras.stage,
      levelName: world.levelName,
      players: world.players.map((p) => ({
        slot: p.slot,
        lives: p.lives,
        score: p.score,
        present: p.present,
        alive: p.tank !== null,
        kills: { ...p.kills },
      })),
      enemyReserve: world.waveQueue.length,
      enemiesRemaining: enemiesRemaining(world),
      baseDestroyed: world.baseDestroyed,
      paused: extras.paused,
      stageCleared: world.status === 'levelComplete',
    },
    events: extras.events,
  };
}
