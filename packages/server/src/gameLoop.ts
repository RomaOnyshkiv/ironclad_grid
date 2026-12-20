import { TICK_MS } from '@ironclad/shared';

export const SNAPSHOT_MS = 1000 / 20;
/** Upper bound on catch-up ticks per pulse, so a long stall can't freeze the server. */
const MAX_CATCH_UP_TICKS = 5;

export interface LoopTarget {
  tick(): void;
  broadcastSnapshot(): void;
}

export interface LoopTimers {
  now(): number;
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export const systemTimers: LoopTimers = {
  now: () => performance.now(),
  setInterval: (callback, ms) => setInterval(callback, ms),
  clearInterval: (handle) => clearInterval(handle as NodeJS.Timeout),
};

/**
 * Fixed-timestep loop: pulses often, and runs as many simulation ticks (30 Hz) and
 * snapshots (20 Hz) as real elapsed time calls for. Timer jitter therefore doesn't
 * change game speed.
 */
export class GameLoop {
  private handle: unknown = null;
  private last = 0;
  private tickDebt = 0;
  private snapshotDebt = 0;
  private readonly target: LoopTarget;
  private readonly timers: LoopTimers;

  constructor(target: LoopTarget, timers: LoopTimers = systemTimers) {
    this.target = target;
    this.timers = timers;
  }

  start(): void {
    if (this.handle !== null) return;
    this.last = this.timers.now();
    this.handle = this.timers.setInterval(() => this.pulse(), TICK_MS / 2);
  }

  stop(): void {
    if (this.handle === null) return;
    this.timers.clearInterval(this.handle);
    this.handle = null;
  }

  /** Exposed for tests; normally driven by the interval. */
  pulse(): void {
    const now = this.timers.now();
    const elapsed = now - this.last;
    this.last = now;

    this.tickDebt += elapsed;
    // Epsilon guards against float drift (e.g. 5 × 33.33… − 4 × 33.33… < 33.33…).
    const due = Math.floor(this.tickDebt / TICK_MS + 1e-9);
    const ticks = Math.min(due, MAX_CATCH_UP_TICKS);
    for (let i = 0; i < ticks; i++) this.target.tick();
    // After a stall, drop the backlog instead of fast-forwarding the game.
    this.tickDebt = due > MAX_CATCH_UP_TICKS ? 0 : Math.max(0, this.tickDebt - ticks * TICK_MS);
    this.snapshotDebt += elapsed;
    if (this.snapshotDebt >= SNAPSHOT_MS) {
      this.target.broadcastSnapshot();
      this.snapshotDebt %= SNAPSHOT_MS;
    }
  }
}
