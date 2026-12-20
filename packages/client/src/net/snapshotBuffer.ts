import {
  decodeTiles,
  TANK_SIZE,
  type SimEvent,
  type SnapshotBullet,
  type SnapshotMessage,
  type SnapshotTank,
  type Tile,
} from '@ironclad/shared';

/** What the renderer draws for one frame. */
export interface RenderFrame {
  tick: number;
  tiles: Tile[];
  tanks: SnapshotTank[];
  bullets: SnapshotBullet[];
  sparkles: SnapshotMessage['sparkles'];
  hud: SnapshotMessage['hud'];
}

interface Entry {
  snap: SnapshotMessage;
  at: number;
  tiles: Tile[];
}

const MAX_ENTRIES = 30;
/** Moves bigger than this between snapshots are jumps (respawns), not motion. */
const TELEPORT_DISTANCE = TANK_SIZE * 2;

/**
 * Keeps recent snapshots with their local arrival times. The renderer samples a moment
 * slightly in the past and gets positions interpolated between the snapshots around it.
 */
export class SnapshotBuffer {
  private entries: Entry[] = [];
  private eventsTakenUpTo = Number.NEGATIVE_INFINITY;

  get size(): number {
    return this.entries.length;
  }

  get latest(): SnapshotMessage | null {
    return this.entries.at(-1)?.snap ?? null;
  }

  push(snap: SnapshotMessage, at: number): void {
    this.entries.push({ snap, at, tiles: decodeTiles(snap.tiles) });
    if (this.entries.length > MAX_ENTRIES)
      this.entries.splice(0, this.entries.length - MAX_ENTRIES);
  }

  clear(): void {
    this.entries = [];
    this.eventsTakenUpTo = Number.NEGATIVE_INFINITY;
  }

  sample(renderAt: number): RenderFrame | null {
    const first = this.entries[0];
    const last = this.entries.at(-1);
    if (!first || !last) return null;
    if (renderAt <= first.at) return frameOf(first);
    if (renderAt >= last.at) return frameOf(last);

    const nextIndex = this.entries.findIndex((e) => e.at > renderAt);
    const a = this.entries[nextIndex - 1] ?? first;
    const b = this.entries[nextIndex] ?? last;
    const alpha = (renderAt - a.at) / (b.at - a.at);
    return {
      ...frameOf(a),
      tanks: blend(a.snap.tanks, b.snap.tanks, alpha),
      bullets: blend(a.snap.bullets, b.snap.bullets, alpha),
    };
  }

  /** Events of snapshots that render time has now reached, each returned once. */
  takeEvents(renderAt: number): SimEvent[] {
    const due = this.entries.filter((e) => e.at > this.eventsTakenUpTo && e.at <= renderAt);
    const lastDue = due.at(-1);
    if (lastDue) this.eventsTakenUpTo = lastDue.at;
    return due.flatMap((e) => e.snap.events);
  }
}

function frameOf(entry: Entry): RenderFrame {
  const { tick, tanks, bullets, sparkles, hud } = entry.snap;
  return { tick, tiles: entry.tiles, tanks, bullets, sparkles, hud };
}

/** Positions from `to`, moved back toward `from` by (1 - alpha), matched by id. */
function blend<T extends { id: number; x: number; y: number }>(
  from: readonly T[],
  to: readonly T[],
  alpha: number,
): T[] {
  const previous = new Map(from.map((item) => [item.id, item]));
  return to.map((item) => {
    const before = previous.get(item.id);
    if (!before) return item;
    const dx = item.x - before.x;
    const dy = item.y - before.y;
    if (Math.abs(dx) + Math.abs(dy) > TELEPORT_DISTANCE) return item;
    return { ...item, x: before.x + dx * alpha, y: before.y + dy * alpha };
  });
}
