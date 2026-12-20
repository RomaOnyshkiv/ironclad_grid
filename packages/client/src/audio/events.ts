import type { SimEvent, SnapshotMessage } from '@ironclad/shared';
import type { Jingle } from './jingles.ts';
import type { OneShot } from './sounds.ts';

const BY_EVENT: Partial<Record<SimEvent['type'], OneShot>> = {
  brickHit: 'brick',
  bulletBlocked: 'clank',
  armorHit: 'armor',
  enemyDestroyed: 'enemyBoom',
  playerDestroyed: 'playerBoom',
  baseDestroyed: 'baseBoom',
  enemySpawning: 'sparkle',
  playerSpawned: 'spawn',
};

/**
 * Sounds for a batch of simulation events. Only player shots make a firing sound, and
 * each sound plays at most once per batch so volleys don't stack into noise.
 */
export function soundsFor(events: readonly SimEvent[]): OneShot[] {
  const out = new Set<OneShot>();
  for (const e of events) {
    if (e.type === 'fired') {
      if (e.side === 'player') out.add('fire');
      continue;
    }
    const sound = BY_EVENT[e.type];
    if (sound) out.add(sound);
  }
  return [...out];
}

type HudPlayers = SnapshotMessage['hud']['players'];

/** Alert when a partner drops; chime when they come back. */
export function presenceSounds(before: HudPlayers | null, after: HudPlayers): OneShot[] {
  if (!before) return [];
  const out: OneShot[] = [];
  for (const p of after) {
    const was = before.find((b) => b.slot === p.slot);
    if (!was) continue;
    if (was.present && !p.present) out.push('alert');
    if (!was.present && p.present) out.push('chime');
  }
  return out;
}

/** Tunes triggered by simulation events (game over/victory come from the gameOver message). */
export function jinglesFor(events: readonly SimEvent[]): Jingle[] {
  return events.some((e) => e.type === 'levelComplete') ? ['stageClear'] : [];
}
