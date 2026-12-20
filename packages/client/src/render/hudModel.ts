import { ENEMIES_PER_STAGE, type SnapshotMessage, type Slot } from '@ironclad/shared';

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
