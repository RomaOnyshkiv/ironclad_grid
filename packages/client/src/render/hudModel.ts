import {
  ENEMIES_PER_STAGE,
  ENEMY_STATS,
  ENEMY_TYPES,
  type SnapshotMessage,
  type Slot,
} from '@ironclad/shared';

export interface HudModel {
  stage: string;
  reserve: number;
  players: { slot: Slot; lives: string; score: string; you: boolean; away: boolean }[];
  /** Shown while a partner is disconnected. */
  banner: string | null;
}

/** What the side panel shows, derived from the snapshot HUD. */
export function hudModel(hud: SnapshotMessage['hud'], you: string | null): HudModel {
  const away = hud.players.filter((p) => !p.present);
  return {
    stage: `STAGE ${hud.stage}`,
    reserve: Math.min(hud.enemyReserve, ENEMIES_PER_STAGE),
    players: hud.players.map((p) => ({
      slot: p.slot,
      lives: p.lives === null ? '∞' : String(p.lives),
      score: String(p.score),
      you: p.slot === you,
      away: !p.present,
    })),
    banner:
      away.length > 0 ? `${away.map((p) => p.slot).join(', ')} away · waiting to rejoin` : null,
  };
}

const ROLE_NAMES = {
  scout: 'Scout',
  trooper: 'Trooper',
  gunner: 'Gunner',
  juggernaut: 'Juggernaut',
};

/** Stage-clear tally: enemies destroyed by type, and the stage's points, per player. */
export function tallyModel(hud: SnapshotMessage['hud']): { title: string; text: string } {
  const col = (v: string | number) => String(v).padStart(7);
  const lines = [' '.repeat(10) + hud.players.map((p) => col(p.slot)).join('')];
  for (const type of ENEMY_TYPES) {
    lines.push(ROLE_NAMES[type].padEnd(10) + hud.players.map((p) => col(p.kills[type])).join(''));
  }
  const points = hud.players.map((p) =>
    ENEMY_TYPES.reduce((sum, type) => sum + p.kills[type] * ENEMY_STATS[type].score, 0),
  );
  lines.push('Points'.padEnd(10) + points.map(col).join(''));
  return { title: `STAGE ${hud.stage} CLEAR`, text: lines.join('\n') };
}
